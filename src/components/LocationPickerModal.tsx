import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { MemberLocation } from '../types/care';
import {
  Check,
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  Search,
  Trash2,
  X,
} from 'lucide-react';

interface LocationPickerModalProps {
  open: boolean;
  memberName: string;
  initialLocation?: MemberLocation | null;
  onSave: (location: MemberLocation | null) => Promise<void>;
  onClose: () => void;
}

// Default center: Nellore, Andhra Pradesh (used only when member has no saved pin yet)
const DEFAULT_CENTER: [number, number] = [14.4426, 79.9865];

function createRoyalPinIcon() {
  return L.divIcon({
    className: 'care-map-pin-icon',
    html: `
      <div style="
        width: 34px;
        height: 34px;
        display: flex;
        align-items: center;
        justify-content: center;
        transform: translate(-50%, -100%);
      ">
        <div style="
          width: 30px;
          height: 30px;
          border-radius: 999px 999px 999px 4px;
          transform: rotate(-45deg);
          background: linear-gradient(135deg, #e11d48 0%, #7c3aed 55%, #1e1b4b 100%);
          border: 2.5px solid #fde68a;
          box-shadow: 0 8px 18px rgba(21, 17, 54, 0.45);
          display: flex;
          align-items: center;
          justify-content: center;
        ">
          <div style="
            width: 10px;
            height: 10px;
            border-radius: 999px;
            background: #fef9c3;
          "></div>
        </div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export const LocationPickerModal: React.FC<LocationPickerModalProps> = ({
  open,
  memberName,
  initialLocation,
  onSave,
  onClose,
}) => {
  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(
    initialLocation ? { lat: initialLocation.lat, lng: initialLocation.lng } : null
  );
  const [label, setLabel] = useState(initialLocation?.label || '');
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<
    { display_name: string; lat: string; lon: string }[]
  >([]);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPin(initialLocation ? { lat: initialLocation.lat, lng: initialLocation.lng } : null);
    setLabel(initialLocation?.label || '');
    setSearchQuery('');
    setSearchResults([]);
    setNotice(null);
  }, [open, initialLocation]);

  const placeOrMoveMarker = (lat: number, lng: number, pan = false, zoom?: number) => {
    const map = mapRef.current;
    if (!map) return;
    setPin({ lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
    if (markerRef.current) {
      markerRef.current.setLatLng([lat, lng]);
    } else {
      const m = L.marker([lat, lng], {
        draggable: true,
        icon: createRoyalPinIcon(),
      }).addTo(map);
      m.on('dragend', () => {
        const pos = m.getLatLng();
        setPin({ lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) });
      });
      markerRef.current = m;
    }
    if (pan) {
      map.setView([lat, lng], zoom ?? Math.max(map.getZoom(), 15), { animate: true });
    }
  };

  useEffect(() => {
    if (!open || !mapDivRef.current) return;

    const startCenter: [number, number] = initialLocation
      ? [initialLocation.lat, initialLocation.lng]
      : DEFAULT_CENTER;
    const startZoom = initialLocation ? 16 : 12;

    const map = L.map(mapDivRef.current, {
      center: startCenter,
      zoom: startZoom,
      zoomControl: true,
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    if (initialLocation) {
      const m = L.marker([initialLocation.lat, initialLocation.lng], {
        draggable: true,
        icon: createRoyalPinIcon(),
      }).addTo(map);
      m.on('dragend', () => {
        const pos = m.getLatLng();
        setPin({ lat: Number(pos.lat.toFixed(6)), lng: Number(pos.lng.toFixed(6)) });
      });
      markerRef.current = m;
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      placeOrMoveMarker(e.latlng.lat, e.latlng.lng, false);
    });

    // Ensure tiles render smoothly across full-screen modal mount
    const t = window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      window.clearTimeout(t);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [open]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    setNotice(null);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`,
        { headers: { 'Accept-Language': 'en' } }
      );
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        setSearchResults(data);
      } else {
        setSearchResults([]);
        setNotice('No place found — try another name or tap directly on the map.');
      }
    } catch {
      setNotice('Search unavailable — tap directly on the map to pin.');
    } finally {
      setSearching(false);
    }
  };

  const handleUseGPS = () => {
    if (!navigator.geolocation) {
      setNotice('GPS not supported on this device/browser.');
      return;
    }
    setGpsLoading(true);
    setNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        placeOrMoveMarker(pos.coords.latitude, pos.coords.longitude, true, 17);
        setGpsLoading(false);
      },
      () => {
        setNotice('Unable to access GPS. Please allow location permission or tap the map.');
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleSave = async () => {
    if (!pin) {
      setNotice('Tap anywhere on the map to drop a pin first.');
      return;
    }
    setSaving(true);
    try {
      const payload: MemberLocation = {
        lat: pin.lat,
        lng: pin.lng,
        ...(label.trim() ? { label: label.trim().slice(0, 200) } : {}),
      };
      await onSave(payload);
      onClose();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to save location.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setSaving(true);
    try {
      await onSave(null);
      onClose();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to remove location.');
    } finally {
      setSaving(false);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 h-[100dvh] z-[10160] flex flex-col bg-indigo-950 text-white animate-pop">
      {/* Top Royal Header */}
      <div className="px-3 sm:px-5 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400/80 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300 flex items-center justify-center shrink-0">
            <MapPin className="w-5 h-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-amber-50 truncate">
              Pin Location — {memberName}
            </h2>
            <p className="text-[11px] text-amber-200/90 font-semibold truncate">
              Tap anywhere on the map or drag the pin to set exact home location
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-amber-300/40 text-amber-100 cursor-pointer shrink-0"
          aria-label="Close map"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Search & GPS Bar */}
      <div className="px-3 sm:px-5 py-2.5 bg-indigo-950/95 border-b border-amber-400/30 flex flex-col sm:flex-row gap-2 shrink-0 relative z-20">
        <form onSubmit={handleSearch} className="relative flex-1 flex gap-1.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-amber-300 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search place (e.g. Muthukur, Nellore, street)..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-white text-slate-900 border-2 border-amber-400/70 text-xs font-bold outline-none focus:border-amber-300"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-indigo-950 text-xs font-extrabold cursor-pointer shrink-0 disabled:opacity-60"
          >
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Search'}
          </button>

          {searchResults.length > 0 && (
            <div className="absolute top-full left-0 right-0 mt-1.5 rounded-2xl bg-white text-slate-900 border-2 border-amber-400 shadow-2xl overflow-hidden z-50 max-h-56 overflow-y-auto">
              {searchResults.map((res, i) => (
                <button
                  key={`${res.lat}-${res.lon}-${i}`}
                  type="button"
                  onClick={() => {
                    placeOrMoveMarker(parseFloat(res.lat), parseFloat(res.lon), true, 16);
                    if (!label.trim()) {
                      setLabel(res.display_name.split(',').slice(0, 2).join(', ').trim());
                    }
                    setSearchResults([]);
                  }}
                  className="w-full px-3 py-2 text-left text-xs font-bold border-b border-purple-100 hover:bg-amber-50 flex items-start gap-2 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                  <span className="line-clamp-2">{res.display_name}</span>
                </button>
              ))}
            </div>
          )}
        </form>

        <button
          type="button"
          onClick={handleUseGPS}
          disabled={gpsLoading}
          className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
        >
          {gpsLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Crosshair className="w-4 h-4" />
          )}
          Use My GPS
        </button>
      </div>

      {/* Interactive Full-Screen Map */}
      <div className="relative flex-1 min-h-[260px] bg-slate-200 z-10">
        <div ref={mapDivRef} className="w-full h-full" />
        {!pin && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-[500] px-3.5 py-1.5 rounded-full bg-indigo-950/90 border border-amber-300 text-amber-100 text-[11px] font-extrabold shadow-lg whitespace-nowrap">
            Tap anywhere on map to drop pin
          </div>
        )}
        {notice && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-[500] px-3.5 py-1.5 rounded-xl bg-rose-600 border border-white/50 text-white text-[11px] font-extrabold shadow-lg max-w-[92%] text-center">
            {notice}
          </div>
        )}
      </div>

      {/* Bottom Save & Landmark Panel */}
      <div className="px-3 sm:px-5 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-indigo-950 border-t-2 border-amber-400/80 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shrink-0">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1">
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={200}
            placeholder="Landmark / Address note (optional, e.g. Near Church St)"
            className="flex-1 px-3 py-2 rounded-xl bg-white text-slate-900 border border-amber-400 text-xs font-bold outline-none focus:border-amber-300"
          />
          {pin && (
            <a
              href={`https://www.google.com/maps?q=${pin.lat},${pin.lng}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 border border-sky-300 text-sky-100 text-[11px] font-extrabold inline-flex items-center justify-center gap-1 shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {pin.lat.toFixed(4)}, {pin.lng.toFixed(4)}
            </a>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 shrink-0">
          {initialLocation && (
            <button
              type="button"
              disabled={saving}
              onClick={handleRemove}
              className="px-3 py-2 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Remove
            </button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/30 text-amber-50 text-xs font-extrabold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || !pin}
            onClick={handleSave}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 hover:brightness-105 text-indigo-950 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-lg cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            Save Location
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
