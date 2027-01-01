import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Eraser, Search, X } from 'lucide-react';
import { setCodeLang, useCodeTranslator } from '../utils/codeTranslator';
import { CodeLangButton } from './CodeLangButton';
import {
  PREACHING_CODE_GROUPS,
  getPreachingNumericCode,
  type PreachingSlotValue,
} from '../utils/preachingCodes';

interface PreachingCodePickerProps {
  open: boolean;
  anchorRect?: DOMRect | null;
  memberName: string;
  slotLabel: string;
  currentValue: PreachingSlotValue;
  onSelect: (code: number | null) => void;
  onClose: () => void;
}

/**
 * Always-centered portal modal for selecting a Preaching code
 * (`101–127`, `201–213`, `301–306`, `401–409`, `501–502`) with live search.
 * Centered cleanly in the viewport on BOTH Phone and PC — never clipped or off-screen!
 */
export const PreachingCodePicker: React.FC<PreachingCodePickerProps> = ({
  open,
  memberName,
  slotLabel,
  currentValue,
  onSelect,
  onClose,
}) => {
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const currentCode = getPreachingNumericCode(currentValue);
  const isLegacyTrue = currentValue === true;
  const allTexts = useMemo(() => {
    const arr: string[] = [];
    PREACHING_CODE_GROUPS.forEach((g) => {
      arr.push(g.title);
      g.options.forEach((o) => arr.push(o.label));
    });
    return arr;
  }, []);
  const { t } = useCodeTranslator(allTexts);

  useEffect(() => {
    if (!open) return;
    setCodeLang('en');
    setQuery('');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const t = window.setTimeout(() => {
      if (window.innerWidth >= 640) searchRef.current?.focus();
    }, 30);
    return () => {
      window.clearTimeout(t);
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKey);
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
          g.title.toLowerCase().includes(q) ||
          t(opt.label).toLowerCase().includes(q) ||
          t(g.title).toLowerCase().includes(q)
      ),
    })).filter((g) => g.options.length > 0);
  }, [query, t]);

  if (!open || typeof document === 'undefined') return null;

  const hasValue = currentCode !== null || isLegacyTrue;

  return createPortal(
    <div
      className="fixed inset-0 z-[10180] bg-slate-900/55 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Select Preaching Code"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[88dvh] care-card rounded-3xl overflow-hidden flex flex-col shadow-2xl border-2 border-amber-400 animate-pop"
      >
        {/* Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-purple-900 to-sky-900 text-amber-50 flex items-center justify-between gap-2 shrink-0 border-b-2 border-amber-400/70">
          <div className="min-w-0">
            <p className="text-sm font-extrabold truncate">{memberName}</p>
            <p className="text-[11px] font-bold text-amber-200/90 truncate">
              {slotLabel} · Tap a code number
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <CodeLangButton />
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Quick Search */}
        <div className="px-3 pt-2.5 pb-2 bg-purple-50/50 border-b border-amber-300/40 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search code or name (e.g. 101, street, admin)..."
              className="w-full pl-8 pr-3 py-2 rounded-xl bg-white border border-amber-300/70 text-xs font-bold outline-none focus:border-sky-500"
            />
          </div>
        </div>

        {/* Grouped Code Options */}
        <div className="p-3 overflow-y-auto care-scroll space-y-3 flex-1">
          {filteredGroups.length === 0 ? (
            <p className="py-8 text-center text-xs font-bold text-slate-400">
              No codes match "{query}"
            </p>
          ) : (
            filteredGroups.map((group) => (
              <div key={group.id} className="space-y-1.5">
                <div
                  className={`px-3 py-1.5 rounded-xl border text-[11px] font-extrabold uppercase tracking-wide ${group.headerCls}`}
                >
                  {t(group.title)}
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
                        className={`w-full px-2.5 py-2 rounded-xl border flex items-center gap-2.5 text-left transition-all cursor-pointer ${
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
                          {t(opt.label)}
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
        <div className="px-3.5 py-2.5 bg-purple-50/70 border-t border-amber-300/60 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-bold text-slate-600">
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
    </div>,
    document.body
  );
};
