import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';

const MONTHS_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function toIso(y: number, mIdx: number, d: number): string {
  return `${y}-${String(mIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function getTodayIso(): string {
  const now = new Date();
  return toIso(now.getFullYear(), now.getMonth(), now.getDate());
}

function formatDisplayDate(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${String(d).padStart(2, '0')} ${MONTHS_SHORT[(m || 1) - 1] || ''} ${y}`;
}

function formatDisplayMonth(mk: string): string {
  if (!mk || !/^\d{4}-\d{2}$/.test(mk)) return '';
  const [y, m] = mk.split('-').map(Number);
  return `${MONTHS_SHORT[(m || 1) - 1] || ''} ${y}`;
}

function computePopoverRect(anchor: DOMRect | null, popW: number, popH: number) {
  if (!anchor || window.innerWidth < 520) {
    return { mode: 'center' as const, top: 0, left: 0 };
  }
  const spaceBelow = window.innerHeight - anchor.bottom - 12;
  const openUp = spaceBelow < popH && anchor.top > spaceBelow;
  const top = openUp
    ? Math.max(10, anchor.top - popH - 6)
    : Math.min(anchor.bottom + 6, Math.max(10, window.innerHeight - popH - 10));
  const left = Math.min(
    Math.max(10, anchor.left),
    Math.max(10, window.innerWidth - popW - 10)
  );
  return { mode: 'anchored' as const, top, left };
}

export interface RoyalDatePickerProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (iso: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export const RoyalDatePicker: React.FC<RoyalDatePickerProps> = ({
  value,
  onChange,
  min,
  max,
  placeholder = 'Select date',
  disabled = false,
  clearable = true,
  size = 'sm',
  className = '',
}) => {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const [viewMode, setViewMode] = useState<'days' | 'months'>('days');

  const todayIso = useMemo(() => getTodayIso(), []);
  const initialYM = useMemo(() => {
    const src = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : todayIso;
    const [y, m] = src.split('-').map(Number);
    return { year: y, monthIdx: (m || 1) - 1 };
  }, [value, todayIso]);

  const [viewYear, setViewYear] = useState(initialYM.year);
  const [viewMonth, setViewMonth] = useState(initialYM.monthIdx);

  const openCalendar = () => {
    if (disabled) return;
    setViewYear(initialYM.year);
    setViewMonth(initialYM.monthIdx);
    setViewMode('days');
    setAnchorRect(triggerRef.current?.getBoundingClientRect() || null);
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popupRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onReposition = () => {
      if (triggerRef.current) setAnchorRect(triggerRef.current.getBoundingClientRect());
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDow = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: { iso: string | null; day: number; dow: number }[] = [];
    for (let i = 0; i < firstDow; i++) {
      cells.push({ iso: null, day: 0, dow: i });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dow = (firstDow + d - 1) % 7;
      cells.push({ iso: toIso(viewYear, viewMonth, d), day: d, dow });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const pos = open ? computePopoverRect(anchorRect, 300, 350) : null;
  const display = formatDisplayDate(value);

  const sizeCls =
    size === 'xs'
      ? 'px-2 py-1 text-[10px] rounded-lg gap-1'
      : size === 'md'
      ? 'px-3 py-2 text-xs rounded-xl gap-2'
      : 'px-2.5 py-1.5 text-[11px] rounded-xl gap-1.5';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={openCalendar}
        className={`inline-flex items-center justify-between border border-amber-400/80 bg-white hover:bg-amber-50/70 hover:border-amber-500 text-indigo-950 font-extrabold shadow-xs transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${sizeCls} ${className}`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
          <CalendarIcon className={`${size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-violet-700 shrink-0`} />
          <span className={display ? 'text-indigo-950 tabular-nums' : 'text-slate-400'}>
            {display || placeholder}
          </span>
        </span>
        {clearable && value && !disabled && (
          <span
            role="button"
            tabIndex={0}
            aria-label="Clear date"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation();
                onChange('');
              }
            }}
            className="p-0.5 rounded-full hover:bg-rose-100 text-slate-400 hover:text-rose-600 shrink-0"
          >
            <X className="w-3 h-3" />
          </span>
        )}
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            className={
              pos.mode === 'center'
                ? 'fixed inset-0 z-[10250] bg-indigo-950/55 backdrop-blur-[2px] flex items-center justify-center p-3'
                : 'fixed inset-0 z-[10250] pointer-events-none'
            }
            onClick={() => pos.mode === 'center' && setOpen(false)}
          >
            <div
              ref={popupRef}
              onClick={(e) => e.stopPropagation()}
              style={
                pos.mode === 'anchored'
                  ? { position: 'fixed', top: `${pos.top}px`, left: `${pos.left}px`, width: '300px' }
                  : { width: '308px', maxWidth: '94vw' }
              }
              className="pointer-events-auto rounded-3xl bg-white border-2 border-amber-400 shadow-[0_24px_60px_rgba(30,27,75,0.42)] overflow-hidden animate-pop"
            >
              {/* Royal Header */}
              <div className="px-3.5 py-2.5 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400/80 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => (viewMode === 'days' ? shiftMonth(-1) : setViewYear((y) => y - 1))}
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-amber-400/30 border border-white/25 text-amber-100 flex items-center justify-center cursor-pointer transition-all active:scale-90"
                  aria-label="Previous"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setViewMode((m) => (m === 'days' ? 'months' : 'days'))}
                  className="px-3 py-1 rounded-full bg-white/12 hover:bg-white/22 border border-amber-300/60 text-xs font-black text-amber-50 tracking-wide cursor-pointer transition-all"
                  title="Switch Month / Year view"
                >
                  {viewMode === 'days' ? `${MONTHS_FULL[viewMonth]} ${viewYear}` : `${viewYear}`}
                </button>

                <button
                  type="button"
                  onClick={() => (viewMode === 'days' ? shiftMonth(1) : setViewYear((y) => y + 1))}
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-amber-400/30 border border-white/25 text-amber-100 flex items-center justify-center cursor-pointer transition-all active:scale-90"
                  aria-label="Next"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {viewMode === 'months' ? (
                <div className="p-3 grid grid-cols-3 gap-2">
                  {MONTHS_SHORT.map((mn, idx) => {
                    const active = idx === viewMonth;
                    return (
                      <button
                        key={mn}
                        type="button"
                        onClick={() => {
                          setViewMonth(idx);
                          setViewMode('days');
                        }}
                        className={`py-2.5 rounded-2xl text-xs font-black border cursor-pointer transition-all hover:scale-105 ${
                          active
                            ? 'bg-gradient-to-r from-indigo-950 to-purple-900 border-amber-400 text-amber-200 shadow-sm'
                            : 'bg-purple-50/50 border-purple-200 text-indigo-950 hover:bg-amber-50 hover:border-amber-400'
                        }`}
                      >
                        {mn}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="p-3 space-y-2">
                  {/* Weekday Headers (Tue & Sat highlighted subtly for worship days!) */}
                  <div className="grid grid-cols-7 gap-1 text-center">
                    {WEEKDAYS.map((wd, idx) => (
                      <div
                        key={wd}
                        className={`text-[10px] font-black uppercase py-1 rounded-lg ${
                          idx === 2 || idx === 6
                            ? 'bg-amber-100/80 text-amber-900'
                            : idx === 0
                            ? 'text-rose-600'
                            : 'text-violet-800/80'
                        }`}
                      >
                        {wd}
                      </div>
                    ))}
                  </div>

                  {/* Day Grid */}
                  <div className="grid grid-cols-7 gap-1">
                    {calendarCells.map((cell, i) => {
                      if (!cell.iso) return <div key={`e-${i}`} className="h-9" />;
                      const isSelected = cell.iso === value;
                      const isToday = cell.iso === todayIso;
                      const isDisabled =
                        Boolean(min && cell.iso < min) || Boolean(max && cell.iso > max);
                      const isWorshipDay = cell.dow === 2 || cell.dow === 6;
                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => {
                            onChange(cell.iso!);
                            setOpen(false);
                          }}
                          className={`h-9 rounded-full text-xs font-extrabold tabular-nums flex items-center justify-center transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                            isSelected
                              ? 'bg-gradient-to-br from-indigo-950 via-purple-800 to-amber-700 text-amber-50 border-2 border-amber-300 shadow-md scale-105'
                              : isToday
                              ? 'bg-amber-100 border-2 border-amber-500 text-indigo-950 hover:scale-105'
                              : isWorshipDay
                              ? 'bg-violet-50/70 text-indigo-950 hover:bg-amber-100 hover:scale-105 border border-purple-200/70'
                              : 'text-slate-800 hover:bg-purple-100/70 hover:scale-105'
                          }`}
                        >
                          {cell.day}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Footer Actions */}
              <div className="px-3 py-2 bg-purple-50/70 border-t border-amber-200/80 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={
                      Boolean(min && todayIso < min) || Boolean(max && todayIso > max)
                    }
                    onClick={() => {
                      onChange(todayIso);
                      setOpen(false);
                    }}
                    className="px-3 py-1 rounded-full bg-amber-400 hover:bg-amber-300 text-indigo-950 text-[10px] font-black cursor-pointer disabled:opacity-40"
                  >
                    Today
                  </button>
                  {clearable && value && (
                    <button
                      type="button"
                      onClick={() => {
                        onChange('');
                        setOpen(false);
                      }}
                      className="px-2.5 py-1 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 text-[10px] font-extrabold cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-2.5 py-1 rounded-full bg-white border border-purple-200 hover:border-amber-400 text-indigo-950 text-[10px] font-extrabold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export interface RoyalMonthPickerProps {
  value: string; // YYYY-MM or ''
  onChange: (monthKey: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export const RoyalMonthPicker: React.FC<RoyalMonthPickerProps> = ({
  value,
  onChange,
  placeholder = 'Select month',
  disabled = false,
  className = '',
}) => {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const todayMonth = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }, []);
  const [viewYear, setViewYear] = useState(() => {
    const src = value && /^\d{4}-\d{2}$/.test(value) ? value : todayMonth;
    return Number(src.slice(0, 4));
  });

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popupRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pos = open ? computePopoverRect(anchorRect, 280, 260) : null;
  const display = formatDisplayMonth(value);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          const src = value && /^\d{4}-\d{2}$/.test(value) ? value : todayMonth;
          setViewYear(Number(src.slice(0, 4)));
          setAnchorRect(triggerRef.current?.getBoundingClientRect() || null);
          setOpen(true);
        }}
        className={`inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border border-amber-400/80 bg-white hover:bg-amber-50/70 text-[11px] font-extrabold text-indigo-950 shadow-xs cursor-pointer disabled:opacity-50 ${className}`}
      >
        <span className="inline-flex items-center gap-1.5 truncate">
          <CalendarIcon className="w-3.5 h-3.5 text-violet-700 shrink-0" />
          <span className={display ? 'text-indigo-950' : 'text-slate-400'}>
            {display || placeholder}
          </span>
        </span>
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            className={
              pos.mode === 'center'
                ? 'fixed inset-0 z-[10250] bg-indigo-950/55 backdrop-blur-[2px] flex items-center justify-center p-3'
                : 'fixed inset-0 z-[10250] pointer-events-none'
            }
            onClick={() => pos.mode === 'center' && setOpen(false)}
          >
            <div
              ref={popupRef}
              onClick={(e) => e.stopPropagation()}
              style={
                pos.mode === 'anchored'
                  ? { position: 'fixed', top: `${pos.top}px`, left: `${pos.left}px`, width: '280px' }
                  : { width: '290px', maxWidth: '92vw' }
              }
              className="pointer-events-auto rounded-3xl bg-white border-2 border-amber-400 shadow-[0_24px_60px_rgba(30,27,75,0.42)] overflow-hidden animate-pop"
            >
              <div className="px-3.5 py-2.5 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400/80 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setViewYear((y) => y - 1)}
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-amber-400/30 border border-white/25 text-amber-100 flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-sm font-black text-amber-50">{viewYear}</span>
                <button
                  type="button"
                  onClick={() => setViewYear((y) => y + 1)}
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-amber-400/30 border border-white/25 text-amber-100 flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="p-3 grid grid-cols-3 gap-2">
                {MONTHS_SHORT.map((mn, idx) => {
                  const mk = `${viewYear}-${String(idx + 1).padStart(2, '0')}`;
                  const active = mk === value;
                  const isCurr = mk === todayMonth;
                  return (
                    <button
                      key={mk}
                      type="button"
                      onClick={() => {
                        onChange(mk);
                        setOpen(false);
                      }}
                      className={`py-2.5 rounded-2xl text-xs font-black border cursor-pointer transition-all hover:scale-105 ${
                        active
                          ? 'bg-gradient-to-r from-indigo-950 to-purple-900 border-amber-400 text-amber-200 shadow-sm'
                          : isCurr
                          ? 'bg-amber-100 border-amber-500 text-indigo-950'
                          : 'bg-purple-50/50 border-purple-200 text-indigo-950 hover:bg-amber-50'
                      }`}
                    >
                      {mn}
                    </button>
                  );
                })}
              </div>
              <div className="px-3 py-2 bg-purple-50/70 border-t border-amber-200/80 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    onChange(todayMonth);
                    setOpen(false);
                  }}
                  className="px-3 py-1 rounded-full bg-amber-400 hover:bg-amber-300 text-indigo-950 text-[10px] font-black cursor-pointer"
                >
                  This Month
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-2.5 py-1 rounded-full bg-white border border-purple-200 text-indigo-950 text-[10px] font-extrabold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
