import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Eraser, X } from 'lucide-react';
import {
  ATTENDANCE_CODE_GROUPS,
  normalizeAttendanceCode,
  type AttendanceSlotValue,
} from '../utils/attendanceCodes';

interface AttendanceCodePickerProps {
  open: boolean;
  anchorRect: DOMRect | null;
  memberName: string;
  slotLabel: string;
  currentValue: AttendanceSlotValue;
  onSelect: (code: number | null) => void;
  onClose: () => void;
}

/**
 * Single shared portal popup for selecting an Attendance Code
 * (`1`, `121–127`, `3`, `32`, `211–219`) or clearing the box.
 * Zero per-row portal overhead — mounts once per view!
 */
export const AttendanceCodePicker: React.FC<AttendanceCodePickerProps> = ({
  open,
  anchorRect,
  memberName,
  slotLabel,
  currentValue,
  onSelect,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const currentCode = normalizeAttendanceCode(currentValue);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; maxHeight: number; centered: boolean }>({
    top: 0,
    left: 0,
    width: 340,
    maxHeight: 500,
    centered: false,
  });

  useLayoutEffect(() => {
    if (!open) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 10;

    // On narrow phones, use a clean centered modal sheet so every code is easy to tap!
    if (vw < 640 || !anchorRect) {
      setPos({
        top: 0,
        left: 0,
        width: Math.min(vw - margin * 2, 420),
        maxHeight: Math.floor(vh * 0.84),
        centered: true,
      });
      return;
    }

    const menuW = Math.min(vw - margin * 2, 360);
    const spaceBelow = vh - anchorRect.bottom - margin;
    const spaceAbove = anchorRect.top - margin;
    const preferredH = 480;

    let left = anchorRect.left + anchorRect.width / 2 - menuW / 2;
    if (left + menuW > vw - margin) left = vw - margin - menuW;
    if (left < margin) left = margin;

    let top = anchorRect.bottom + 6;
    let maxHeight = Math.min(preferredH, Math.max(240, spaceBelow - 6));

    if (spaceBelow < 280 && spaceAbove > spaceBelow) {
      maxHeight = Math.min(preferredH, Math.max(240, spaceAbove - 6));
      top = Math.max(margin, anchorRect.top - maxHeight - 6);
    }

    setPos({ top, left, width: menuW, maxHeight, centered: false });
  }, [open, anchorRect]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside, { passive: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const panel = (
    <div
      ref={menuRef}
      role="dialog"
      aria-label="Select Attendance Code"
      onClick={(e) => e.stopPropagation()}
      style={
        pos.centered
          ? { width: `${pos.width}px`, maxHeight: `${pos.maxHeight}px` }
          : {
              position: 'fixed',
              top: `${pos.top}px`,
              left: `${pos.left}px`,
              width: `${pos.width}px`,
              maxHeight: `${pos.maxHeight}px`,
              zIndex: 9999,
            }
      }
      className="care-card rounded-3xl overflow-hidden flex flex-col shadow-2xl border-2 border-amber-400 animate-pop"
    >
      {/* Header */}
      <div className="px-4 py-2.5 bg-gradient-to-r from-indigo-950 via-purple-900 to-indigo-950 text-amber-50 flex items-center justify-between gap-2 shrink-0 border-b-2 border-amber-400/70">
        <div className="min-w-0">
          <p className="text-xs font-extrabold truncate">{memberName}</p>
          <p className="text-[10px] font-bold text-amber-200/90 truncate">
            {slotLabel} · Tap a number code
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Grouped Code Options */}
      <div className="p-2.5 overflow-y-auto care-scroll space-y-2.5 flex-1">
        {ATTENDANCE_CODE_GROUPS.map((group) => (
          <div key={group.id} className="space-y-1">
            <div className={`px-2.5 py-1 rounded-xl border text-[10px] font-extrabold uppercase tracking-wide ${group.headerCls}`}>
              <div>{group.title}</div>
              {group.subtitle && (
                <div className="normal-case font-semibold opacity-80 text-[9px] mt-0.5">
                  {group.subtitle}
                </div>
              )}
            </div>
            <div className="space-y-1">
              {group.options.map((opt) => {
                const selected = currentCode === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => {
                      onSelect(opt.code);
                      onClose();
                    }}
                    className={`w-full px-2 py-1.5 rounded-xl border flex items-center gap-2.5 text-left transition-all cursor-pointer ${
                      selected
                        ? 'bg-amber-100/90 border-amber-500 ring-1 ring-amber-400'
                        : 'bg-white border-purple-100 hover:bg-amber-50/70 hover:border-amber-300'
                    }`}
                  >
                    <span
                      className={`min-w-[42px] h-7 px-1.5 rounded-lg border text-xs font-extrabold tabular-nums flex items-center justify-center shrink-0 shadow-xs ${group.badgeCls}`}
                    >
                      {opt.code}
                    </span>
                    <span className="text-xs font-bold text-slate-800 leading-snug flex-1 min-w-0">
                      {opt.label}
                    </span>
                    {selected && (
                      <Check className="w-4 h-4 text-emerald-600 stroke-[3] shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Footer Clear Action */}
      <div className="px-3 py-2 bg-purple-50/70 border-t border-amber-300/60 flex items-center justify-between gap-2 shrink-0">
        <span className="text-[10px] font-bold text-slate-600">
          Current:{' '}
          <strong className="text-indigo-950">
            {currentCode !== null ? currentCode : 'Empty'}
          </strong>
        </span>
        <div className="flex items-center gap-1.5">
          {currentCode !== null && (
            <button
              type="button"
              onClick={() => {
                onSelect(null);
                onClose();
              }}
              className="px-3 py-1.5 rounded-xl bg-rose-100 hover:bg-rose-200 border border-rose-400 text-rose-800 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <Eraser className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl bg-white border border-purple-200 text-slate-700 text-[11px] font-extrabold cursor-pointer hover:bg-slate-50"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(
    pos.centered ? (
      <div
        className="fixed inset-0 z-[9999] bg-slate-900/50 flex items-center justify-center p-3"
        onClick={onClose}
      >
        {panel}
      </div>
    ) : (
      panel
    ),
    document.body
  );
};
