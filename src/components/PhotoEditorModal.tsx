import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Crop,
  Eraser,
  Pipette,
  RotateCcw,
  RotateCw,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface PhotoEditorModalProps {
  open: boolean;
  imageUrl: string;
  memberName: string;
  onApply: (editedFile: File) => void;
  onCancel: () => void;
}

type AspectPreset = { id: '3:4' | '1:1' | '4:5' | 'orig'; label: string; w: number; h: number };

const ASPECT_PRESETS: AspectPreset[] = [
  { id: '3:4', label: 'Passport 3:4', w: 600, h: 800 },
  { id: '1:1', label: 'Square 1:1', w: 720, h: 720 },
  { id: '4:5', label: 'Portrait 4:5', w: 640, h: 800 },
  { id: 'orig', label: 'Original', w: 720, h: 900 },
];

const BG_SWATCHES: { id: string; label: string; color: string | null }[] = [
  { id: 'orig', label: 'Original', color: null },
  { id: 'white', label: 'White', color: '#FFFFFF' },
  { id: 'transparent', label: 'Remove BG', color: 'transparent' },
  { id: 'blue', label: 'Passport Blue', color: '#2563EB' },
  { id: 'sky', label: 'Light Blue', color: '#DBEAFE' },
  { id: 'royal', label: 'Royal Indigo', color: '#312E81' },
  { id: 'cream', label: 'Soft Cream', color: '#F7F3EA' },
  { id: 'grey', label: 'Studio Grey', color: '#E5E7EB' },
  { id: 'rose', label: 'Rose Tint', color: '#FCE7F3' },
];

function colorDistance(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Fast client-side edge flood background removal (zero WASM downloads, works offline!).
 * Samples either the user's tapped key color OR auto-samples the top/side border colors,
 * then flood-fills inward smoothly with soft edge feathering.
 */
function applyBackgroundCutout(
  srcCanvas: HTMLCanvasElement,
  tolerance: number,
  keyRgb: [number, number, number] | null,
  bgColor: string
): HTMLCanvasElement {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  if (!ctx) return srcCanvas;

  ctx.drawImage(srcCanvas, 0, 0);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Build seed colors from border corners/edges (or tapped eyedropper color)
  const seeds: [number, number, number][] = [];
  if (keyRgb) {
    seeds.push(keyRgb);
  } else {
    const samplePoints: [number, number][] = [
      [4, 4],
      [Math.floor(w / 2), 4],
      [w - 5, 4],
      [4, Math.floor(h * 0.25)],
      [w - 5, Math.floor(h * 0.25)],
      [4, Math.floor(h * 0.5)],
      [w - 5, Math.floor(h * 0.5)],
    ];
    for (const [sx, sy] of samplePoints) {
      const idx = (Math.max(0, Math.min(h - 1, sy)) * w + Math.max(0, Math.min(w - 1, sx))) * 4;
      seeds.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
  }

  const distToSeeds = (idx: number) => {
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    let best = 999;
    for (const [sr, sg, sb] of seeds) {
      const d = colorDistance(r, g, b, sr, sg, sb);
      if (d < best) best = d;
    }
    return best;
  };

  // BFS flood fill from borders (protects subject interior like shirts/teeth!)
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const push = (x: number, y: number) => {
    const p = y * w + x;
    if (visited[p]) return;
    visited[p] = 1;
    queue[tail++] = p;
  };

  for (let x = 0; x < w; x++) {
    push(x, 0);
    push(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    push(0, y);
    push(w - 1, y);
  }

  const softBand = Math.max(12, tolerance * 0.35);

  while (head < tail) {
    const p = queue[head++];
    const idx = p * 4;
    const d = distToSeeds(idx);
    if (d <= tolerance) {
      data[idx + 3] = 0;
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0) push(x - 1, y);
      if (x < w - 1) push(x + 1, y);
      if (y > 0) push(x, y - 1);
      if (y < h - 1) push(x, y + 1);
    } else if (d <= tolerance + softBand) {
      const alphaFactor = (d - tolerance) / softBand;
      data[idx + 3] = Math.round(data[idx + 3] * alphaFactor);
    }
  }

  ctx.putImageData(imgData, 0, 0);

  if (bgColor === 'transparent') return out;

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = w;
  finalCanvas.height = h;
  const fCtx = finalCanvas.getContext('2d');
  if (!fCtx) return out;
  fCtx.fillStyle = bgColor;
  fCtx.fillRect(0, 0, w, h);
  fCtx.drawImage(out, 0, 0);
  return finalCanvas;
}

export const PhotoEditorModal: React.FC<PhotoEditorModalProps> = ({
  open,
  imageUrl,
  memberName,
  onApply,
  onCancel,
}) => {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const [imgReady, setImgReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [aspect, setAspect] = useState<AspectPreset['id']>('3:4');
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  const [bgMode, setBgMode] = useState<string>('orig');
  const [customBg, setCustomBg] = useState('#FFFFFF');
  const [tolerance, setTolerance] = useState(52);
  const [eyedropperActive, setEyedropperActive] = useState(false);
  const [keyRgb, setKeyRgb] = useState<[number, number, number] | null>(null);
  const [exporting, setExporting] = useState(false);

  // Load image cleanly (with anonymous CORS attempt so saved Drive photos can also be edited!)
  useEffect(() => {
    if (!open || !imageUrl) return;
    setImgReady(false);
    setLoadError(null);
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
    setBgMode('orig');
    setKeyRgb(null);
    setEyedropperActive(false);

    const img = new Image();
    if (!imageUrl.startsWith('blob:') && !imageUrl.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      loadedImgRef.current = img;
      setImgReady(true);
    };
    img.onerror = () => {
      setLoadError('Could not load image for editing (try choosing the photo file again).');
    };
    img.src = imageUrl;
  }, [open, imageUrl]);

  const getTargetSize = useCallback(() => {
    const img = loadedImgRef.current;
    if (aspect === 'orig' && img) {
      const maxDim = 860;
      const isRot = Math.abs(rotation % 180) === 90;
      const iw = isRot ? img.naturalHeight : img.naturalWidth;
      const ih = isRot ? img.naturalWidth : img.naturalHeight;
      const scale = Math.min(1, maxDim / Math.max(iw, ih));
      return { w: Math.max(200, Math.round(iw * scale)), h: Math.max(200, Math.round(ih * scale)) };
    }
    const found = ASPECT_PRESETS.find((p) => p.id === aspect) || ASPECT_PRESETS[0];
    return { w: found.w, h: found.h };
  }, [aspect, rotation]);

  const drawRawCropped = useCallback(
    (targetW: number, targetH: number): HTMLCanvasElement | null => {
      const img = loadedImgRef.current;
      if (!img) return null;
      const c = document.createElement('canvas');
      c.width = targetW;
      c.height = targetH;
      const ctx = c.getContext('2d');
      if (!ctx) return null;

      const isRot = Math.abs(rotation % 180) === 90;
      const baseW = isRot ? img.naturalHeight : img.naturalWidth;
      const baseH = isRot ? img.naturalWidth : img.naturalHeight;
      const coverScale = Math.max(targetW / baseW, targetH / baseH) * zoom;

      ctx.save();
      ctx.translate(targetW / 2 + pan.x * (targetW / 320), targetH / 2 + pan.y * (targetH / 320));
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(coverScale, coverScale);
      ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
      ctx.restore();
      return c;
    },
    [zoom, rotation, pan]
  );

  // Render preview canvas whenever controls change
  useEffect(() => {
    if (!open || !imgReady) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const { w, h } = getTargetSize();
    // Keep preview snappy (~380px wide)
    const pScale = Math.min(1, 380 / w);
    const pw = Math.round(w * pScale);
    const ph = Math.round(h * pScale);
    const raw = drawRawCropped(pw, ph);
    if (!raw) return;

    const chosenColor =
      bgMode === 'custom'
        ? customBg
        : BG_SWATCHES.find((s) => s.id === bgMode)?.color ?? null;

    const processed =
      chosenColor !== null ? applyBackgroundCutout(raw, tolerance, keyRgb, chosenColor) : raw;

    canvas.width = pw;
    canvas.height = ph;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, pw, ph);
    ctx.drawImage(processed, 0, 0);
  }, [open, imgReady, getTargetSize, drawRawCropped, bgMode, customBg, tolerance, keyRgb]);

  if (!open) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    if (eyedropperActive) {
      // Sample tapped pixel color from raw cropped image for accurate background removal
      const rect = canvas.getBoundingClientRect();
      const px = Math.round(((e.clientX - rect.left) / rect.width) * canvas.width);
      const py = Math.round(((e.clientY - rect.top) / rect.height) * canvas.height);
      const raw = drawRawCropped(canvas.width, canvas.height);
      const ctx = raw?.getContext('2d');
      if (ctx) {
        const d = ctx.getImageData(
          Math.max(0, Math.min(canvas.width - 1, px)),
          Math.max(0, Math.min(canvas.height - 1, py)),
          1,
          1
        ).data;
        setKeyRgb([d[0], d[1], d[2]]);
        if (bgMode === 'orig') setBgMode('white');
      }
      setEyedropperActive(false);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const handleApply = async () => {
    setExporting(true);
    setLoadError(null);
    try {
      const { w, h } = getTargetSize();
      const raw = drawRawCropped(w, h);
      if (!raw) throw new Error('Image not ready.');
      const chosenColor =
        bgMode === 'custom'
          ? customBg
          : BG_SWATCHES.find((s) => s.id === bgMode)?.color ?? null;
      const finalCanvas =
        chosenColor !== null ? applyBackgroundCutout(raw, tolerance, keyRgb, chosenColor) : raw;

      const isTransparent = chosenColor === 'transparent';
      const mime = isTransparent ? 'image/png' : 'image/jpeg';
      const ext = isTransparent ? 'png' : 'jpg';
      const blob = await new Promise<Blob | null>((resolve) =>
        finalCanvas.toBlob(resolve, mime, 0.92)
      );
      if (!blob) {
        throw new Error('Browser blocked exporting this photo (please choose the image file again to edit).');
      }
      const safeName = memberName.replace(/[\\/:*?"<>|]/g, '').trim() || 'member';
      onApply(new File([blob], `${safeName}.${ext}`, { type: mime }));
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Could not export edited photo (try re-picking the image file).'
      );
    } finally {
      setExporting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10050] bg-indigo-950/85 flex items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !exporting) onCancel();
      }}
    >
      <div className="w-full h-full sm:h-[92dvh] sm:max-w-3xl sm:rounded-3xl bg-[#faf6ee] border-0 sm:border-2 border-amber-400 shadow-2xl flex flex-col overflow-hidden animate-pop">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 px-4 py-3 border-b-2 border-amber-400 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 style={{ color: '#FFFFFF' }} className="text-sm sm:text-base font-extrabold flex items-center gap-2 truncate">
              <Crop className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="truncate">Edit Photo — {memberName}</span>
            </h3>
            <p className="text-[10px] font-bold text-amber-200">
              Drag to crop · Zoom / Rotate · Change or Remove Background
            </p>
          </div>
          <button
            type="button"
            disabled={exporting}
            onClick={onCancel}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Workspace */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          {/* Preview Canvas */}
          <div className="md:col-span-6 flex flex-col items-center gap-2">
            <div
              className="relative rounded-2xl border-2 border-amber-400/80 shadow-md overflow-hidden flex items-center justify-center max-w-full"
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                backgroundSize: '16px 16px',
                backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
              }}
            >
              <canvas
                ref={previewCanvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`max-h-[340px] w-auto block touch-none ${
                  eyedropperActive ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'
                }`}
              />
              {/* Rule-of-thirds crop guides */}
              <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 opacity-35">
                {Array.from({ length: 9 }).map((_, i) => (
                  <div key={i} className="border border-white/80" />
                ))}
              </div>
              {eyedropperActive && (
                <div className="absolute top-2 inset-x-2 px-2.5 py-1 rounded-lg bg-indigo-950/85 text-amber-200 text-[10px] font-extrabold text-center pointer-events-none">
                  Tap directly on the background color to remove it
                </div>
              )}
            </div>
            {loadError && (
              <p className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-300 rounded-xl px-3 py-1.5 text-center">
                {loadError}
              </p>
            )}
          </div>

          {/* Controls */}
          <div className="md:col-span-6 space-y-3.5">
            {/* Crop Aspect */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-950 flex items-center gap-1">
                <Crop className="w-3.5 h-3.5 text-violet-700" />
                Crop Size
              </p>
              <div className="flex flex-wrap gap-1.5">
                {ASPECT_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setAspect(p.id)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border cursor-pointer transition-all ${
                      aspect === p.id
                        ? 'bg-indigo-950 border-amber-400 text-amber-100'
                        : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Zoom & Rotate */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-extrabold text-indigo-950">
                <span className="inline-flex items-center gap-1">
                  <ZoomIn className="w-3.5 h-3.5 text-sky-700" />
                  Zoom ({zoom.toFixed(1)}×)
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r - 90) % 360)}
                    className="p-1.5 rounded-lg bg-white border border-purple-200 hover:border-amber-400 text-indigo-950 cursor-pointer"
                    title="Rotate Left"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRotation((r) => (r + 90) % 360)}
                    className="p-1.5 rounded-lg bg-white border border-purple-200 hover:border-amber-400 text-indigo-950 cursor-pointer"
                    title="Rotate Right"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setPan({ x: 0, y: 0 });
                      setRotation(0);
                    }}
                    className="px-2 py-1 rounded-lg bg-white border border-purple-200 hover:border-amber-400 text-[10px] font-extrabold text-slate-700 cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <ZoomOut className="w-3.5 h-3.5 text-slate-500" />
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="flex-1 accent-violet-700"
                />
                <ZoomIn className="w-3.5 h-3.5 text-slate-500" />
              </div>
            </div>

            {/* Background Remove / Change */}
            <div className="space-y-2 pt-2 border-t border-amber-200">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-950 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  Background
                </p>
                <button
                  type="button"
                  onClick={() => setEyedropperActive((a) => !a)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-extrabold border inline-flex items-center gap-1 cursor-pointer ${
                    eyedropperActive
                      ? 'bg-amber-400 border-amber-500 text-indigo-950'
                      : 'bg-white border-purple-200 text-violet-800 hover:border-amber-400'
                  }`}
                  title="Tap the background color directly on the photo"
                >
                  <Pipette className="w-3 h-3" />
                  {eyedropperActive ? 'Tap Photo...' : 'Pick BG Color'}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {BG_SWATCHES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setBgMode(s.id)}
                    className={`px-2 py-1 rounded-xl text-[10px] font-extrabold border inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                      bgMode === s.id
                        ? 'bg-indigo-950 border-amber-400 text-amber-100 shadow-xs'
                        : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                    }`}
                  >
                    {s.id === 'transparent' ? (
                      <Eraser className="w-3 h-3" />
                    ) : s.color ? (
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-slate-400 shrink-0"
                        style={{ backgroundColor: s.color }}
                      />
                    ) : null}
                    {s.label}
                  </button>
                ))}
                <label className="px-2 py-1 rounded-xl text-[10px] font-extrabold border border-purple-200 bg-white text-slate-700 inline-flex items-center gap-1 cursor-pointer hover:border-amber-400">
                  <input
                    type="color"
                    value={customBg}
                    onChange={(e) => {
                      setCustomBg(e.target.value);
                      setBgMode('custom');
                    }}
                    className="w-4 h-4 p-0 border-0 rounded cursor-pointer"
                  />
                  Custom
                </label>
              </div>

              {bgMode !== 'orig' && (
                <div className="space-y-1 bg-white/80 rounded-xl p-2 border border-purple-200">
                  <div className="flex items-center justify-between text-[10px] font-bold text-slate-700">
                    <span>Removal Sensitivity</span>
                    <span className="font-extrabold text-violet-800">{tolerance}</span>
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={140}
                    value={tolerance}
                    onChange={(e) => setTolerance(Number(e.target.value))}
                    className="w-full accent-amber-500"
                  />
                  <p className="text-[9px] font-bold text-slate-500">
                    Tip: For best results, tap <strong>Pick BG Color</strong> and touch the wall behind the person.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 bg-white border-t-2 border-amber-400/60 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            disabled={exporting}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!imgReady || exporting}
            onClick={handleApply}
            className="care-btn-primary px-5 py-2 rounded-xl text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Check className="w-4 h-4 text-amber-300" />
            {exporting ? 'Applying...' : 'Apply Edit'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
