import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCare } from '../context/CareContext';
import type { HierarchyState, Member } from '../types/care';
import { formatLifeNumber } from '../utils/lifeNumber';
import { getMemberHierarchyFields } from '../utils/scope';
import { Search, UserCheck, X } from 'lucide-react';

interface MemberSearchPickerProps {
  value: string;
  onSelect: (member: Member | null) => void;
  members: Member[]; // Pre-filtered candidate pool (e.g. same Main Zion!)
  hierarchy: HierarchyState;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  tone?: 'pink' | 'violet' | 'sky' | 'amber' | 'emerald' | 'teal';
  compact?: boolean;
}

const TONE_CLS: Record<NonNullable<MemberSearchPickerProps['tone']>, string> = {
  pink: 'border-pink-300 focus:border-pink-500 bg-pink-50/40',
  violet: 'border-violet-300 focus:border-violet-500 bg-violet-50/40',
  sky: 'border-sky-300 focus:border-sky-500 bg-sky-50/40',
  amber: 'border-amber-300 focus:border-amber-500 bg-amber-50/40',
  emerald: 'border-emerald-300 focus:border-emerald-500 bg-emerald-50/40',
  teal: 'border-teal-300 focus:border-teal-500 bg-teal-50/40',
};

/**
 * Strict Member-only autocomplete picker rendered in a portal so it is NEVER
 * clipped inside scrollable tables/cards. Users type Name / Life Number / Phone
 * and MUST select a real member from the list (no free-text saved!).
 */
export const MemberSearchPicker: React.FC<MemberSearchPickerProps> = ({
  value,
  onSelect,
  members,
  hierarchy,
  placeholder = 'Search member...',
  disabled = false,
  className = '',
  tone = 'pink',
  compact = true,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const { careUser } = useCare();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(value);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; up: boolean }>({
    top: 0,
    left: 0,
    width: 240,
    up: false,
  });

  // Keep visible input aligned with external committed value when menu is closed
  useEffect(() => {
    if (!open) setQuery(value);
  }, [value, open]);

  const updatePos = () => {
    const el = inputRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuH = 240;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < menuH && rect.top > spaceBelow;
    const width = Math.max(rect.width, 240);
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    setPos({
      top: openUp ? Math.max(8, rect.top - 4) : rect.bottom + 4,
      left: Math.min(Math.max(8, rect.left), maxLeft),
      width: Math.min(width, window.innerWidth - 16),
      up: openUp,
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePos();
    const onScrollOrResize = () => updatePos();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (inputRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
      setQuery(value); // Revert any un-selected typed text!
    };
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    document.addEventListener('mousedown', onDown, true);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      document.removeEventListener('mousedown', onDown, true);
    };
  }, [open, value]);

  const filtered = useMemo(() => {
    if (!open) return [];
    const raw = query.trim().toLowerCase();
    const qNorm = raw.replace(/[^a-z0-9]/g, '');
    const list: Member[] = [];
    for (let i = 0; i < members.length; i++) {
      const m = members[i];
      if (m.deleted) continue;
      if (!raw) {
        list.push(m);
      } else {
        const life = formatLifeNumber(m.lifeNumber, careUser, m.id).toLowerCase();
        const lifeMatch =
          Boolean(life) &&
          (life.includes(raw) || (qNorm.length > 0 && life.replace(/[^a-z0-9]/g, '').includes(qNorm)));
        if (
          m.name.toLowerCase().includes(raw) ||
          lifeMatch ||
          (m.phone || '').toLowerCase().includes(raw)
        ) {
          list.push(m);
        }
      }
      if (list.length >= 40) break;
    }
    return list;
  }, [open, query, members]);

  const handlePick = (m: Member) => {
    setQuery(m.name);
    setOpen(false);
    onSelect(m);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    setQuery('');
    setOpen(false);
    onSelect(null);
  };

  return (
    <div className={`relative flex-1 min-w-0 ${className}`}>
      <div className="relative flex items-center">
        <Search className="w-3 h-3 text-slate-400 absolute left-2 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          disabled={disabled}
          value={open ? query : value}
          onFocus={() => {
            if (disabled) return;
            setQuery(value);
            setOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              setQuery(value);
              inputRef.current?.blur();
            } else if (e.key === 'Enter' && open && filtered.length === 1) {
              e.preventDefault();
              handlePick(filtered[0]);
            }
          }}
          placeholder={disabled ? 'Locked' : placeholder}
          title={value ? `${value} (Select from Members list)` : 'Type Name or Life No. & select from Members list'}
          className={`w-full pl-6 pr-6 ${
            compact ? 'py-1 text-[11px]' : 'py-2 text-xs'
          } rounded-lg border font-bold text-slate-800 outline-none disabled:bg-slate-100 disabled:text-slate-500 ${
            TONE_CLS[tone]
          }`}
        />
        {!disabled && (value || (open && query)) && (
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleClear}
            title="Clear"
            className="p-0.5 rounded text-slate-400 hover:text-rose-600 absolute right-1.5 cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {open &&
        !disabled &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: 'fixed',
              top: pos.up ? undefined : `${pos.top}px`,
              bottom: pos.up ? `${window.innerHeight - pos.top}px` : undefined,
              left: `${pos.left}px`,
              width: `${pos.width}px`,
            }}
            className="z-[10150] rounded-2xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden animate-pop"
          >
            <div className="px-2.5 py-1.5 bg-indigo-950 text-amber-100 text-[10px] font-extrabold flex items-center justify-between gap-2">
              <span className="truncate">Select Member ({members.length})</span>
              <span className="text-amber-300/90 shrink-0">Only from list</span>
            </div>
            <div className="max-h-56 overflow-y-auto care-scroll divide-y divide-purple-50">
              {filtered.length === 0 ? (
                <div className="px-3 py-4 text-center text-[11px] font-bold text-slate-500">
                  No matching member found in list.
                </div>
              ) : (
                filtered.map((m) => {
                  const f = getMemberHierarchyFields(m, hierarchy);
                  const isSelected = value && value.toLowerCase() === m.name.toLowerCase();
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handlePick(m);
                      }}
                      className={`w-full px-2.5 py-2 text-left hover:bg-amber-50 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isSelected ? 'bg-emerald-50' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-extrabold text-indigo-950 truncate flex items-center gap-1.5">
                          <span className="truncate">{m.name}</span>
                          {m.lifeNumber && (
                            <span className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-400 text-teal-900 text-[9px] font-extrabold shrink-0">
                              {formatLifeNumber(m.lifeNumber, careUser, m.id)}
                            </span>
                          )}
                        </p>
                        <p className="text-[10px] font-bold text-slate-500 truncate mt-0.5">
                          {f.area} · {f.age} · {f.group} · {f.unit}
                        </p>
                      </div>
                      {isSelected && <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
