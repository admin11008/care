import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Eraser, Search, X } from 'lucide-react';
import {
  PREACHING_CODE_GROUPS,
  getPreachingNumericCode,
  type PreachingSlotValue,
} from '../utils/preachingCodes';

interface PreachingCodePickerProps {
  open: boolean;
  anchorRect: DOMRect | null;
  memberName: string;
  slotLabel: string;
  currentValue: PreachingSlotValue;
  onSelect: (code: number | null) => void;
  onClose: () => void;
}

/**
 * Single shared portal popup for selecting a Preaching code
 * (`101–127`, `201–213`, `301–306`, `401–409`, `501–502`) with live search.
 */
export const PreachingCodePicker: React.FC<PreachingCodePickerProps> = ({
  open,
  anchorRect,
  memberName,
  slotLabel,
  currentValue,
  onSelect,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const currentCode = getPreachingNumericCode(currentValue);
  const isLegacyTrue = currentValue === true;

  const [pos, setPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    centered: boolean;
  }>({ top: 0, left: 0, width: 370, maxHeight: 540, centered: false });

  useEffect(() => {
    if (open) {
      setQuery('');
      const t = window.setTimeout(() => {
        if (window.innerWidth >= 640) searchRef.current?.focus();
      }, 20);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 10;

    if (vw < 640 || !anchorRect) {
      setPos({
        top: 0,
        left: 0,
        width: Math.min(vw - margin * 2, 420),
        maxHeight: Math.floor(vh * 0.86),
        centered: true,
      });
      return;
    }

    const menuW = Math.min(vw - margin * 2, 380);
    const spaceBelow = vh - anchorRect.bottom - margin;
    const spaceAbove = anchorRect.top - margin;
    const preferredH = 520;

    let left = anchorRect.left + anchorRect.width / 2 - menuW / 2;
    if (left + menuW > vw - margin) left = vw - margin - menuW;
    if (left < margin) left = margin;

    let top = anchorRect.bottom + 6;
    let maxHeight = Math.min(preferredH, Math.max(260, spaceBelow - 6));

    if (spaceBelow < 300 && spaceAbove > spaceBelow) {
      maxHeight = Math.min(preferredH, Math.max(260, spaceAbove - 6));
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

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PREACHING_CODE_GROUPS;
    return PREACHING_CODE_GROUPS.map((g) => ({
      ...g,
      options: g.options.filter(
        (opt) =>
          String(opt.code).includes(q) ||
          opt.label.toLowerCase().includes(q) ||
          g.title.toLowerCase().includes(q)
      ),
    })).filter((g) => g.options.length > 0);
  }, [query]);

  if (!open || typeof document === 'undefined') return null;

  const hasValue = currentCode !== null || isLegacyTrue;

  const panel = (
    <div
      ref={menuRef}
      role="dialog"
      aria-label="Select Preaching Code"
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
      <div className="px-4 py-2.5 bg-gradient-to-r from-indigo-950 via-purple-900 to-sky-900 text-amber-50 flex items-center justify-between gap-2 shrink-0 border-b-2 border-amber-400/70">
        <div className="min-w-0">
          <p className="text-xs font-extrabold truncate">{memberName}</p>
          <p className="text-[10px] font-bold text-amber-200/90 truncate">
            {slotLabel} · Tap a code number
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

      {/* Quick Search */}
      <div className="px-2.5 pt-2.5 pb-1.5 bg-purple-50/50 border-b border-amber-300/40 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            ref={searchRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search code or name (e.g. 101, street, admin)..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-amber-300/70 text-xs font-bold outline-none focus:border-sky-500"
          />
        </div>
      </div>

      {/* Grouped Code Options */}
      <div className="p-2.5 overflow-y-auto care-scroll space-y-2.5 flex-1">
        {filteredGroups.length === 0 ? (
          <p className="py-6 text-center text-xs font-bold text-slate-400">
            No codes match "{query}"
          </p>
        ) : (
          filteredGroups.map((group) => (
            <div key={group.id} className="space-y-1">
              <div
                className={`px-2.5 py-1 rounded-xl border text-[10px] font-extrabold uppercase tracking-wide ${group.headerCls}`}
              >
                {group.title}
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
                        className={`min-w-[44px] h-7 px-1.5 rounded-lg border text-xs font-extrabold tabular-nums flex items-center justify-center shrink-0 shadow-xs ${group.badgeCls}`}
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
          ))
        )}
      </div>

      {/* Footer Clear Action */}
      <div className="px-3 py-2 bg-purple-50/70 border-t border-amber-300/60 flex items-center justify-between gap-2 shrink-0">
        <span className="text-[10px] font-bold text-slate-600">
          Current:{' '}
          <strong className="text-indigo-950">
            {currentCode !== null ? currentCode : isLegacyTrue ? '✓ (Old tick)' : 'Empty'}
          </strong>
        </span>
        <div className="flex items-center gap-1.5">
          {hasValue && (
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
