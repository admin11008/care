import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export type CuteSelectTone = 'royal' | 'pink' | 'violet' | 'sky' | 'amber' | 'emerald';

export interface CuteSelectOption {
  value: string;
  /** Compact text shown inside the closed trigger button */
  label: string;
  /** Optional cute sub-label/full name shown inside the open dropdown menu */
  sublabel?: string;
}

interface CuteSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: CuteSelectOption[];
  placeholder?: string;
  /** Cute mini header shown at top of the open menu (e.g. "Unit", "Group") */
  menuTitle?: string;
  tone?: CuteSelectTone;
  size?: 'xs' | 'sm';
  align?: 'left' | 'center';
  className?: string;
  title?: string;
  disabled?: boolean;
  /** Minimum width of the floating popup menu */
  menuMinWidth?: number;
}

const TONE_CLASSES: Record<
  CuteSelectTone,
  {
    trigger: string;
    activeRow: string;
    checkBg: string;
    headerText: string;
    headerDot: string;
  }
> = {
  royal: {
    trigger: 'cute-sel-royal',
    activeRow: 'cute-opt-active-royal',
    checkBg: 'bg-gradient-to-br from-indigo-900 to-purple-700 text-amber-200',
    headerText: 'text-indigo-950',
    headerDot: 'bg-amber-500',
  },
  pink: {
    trigger: 'cute-sel-pink',
    activeRow: 'cute-opt-active-pink',
    checkBg: 'bg-gradient-to-br from-pink-500 to-rose-500 text-white',
    headerText: 'text-pink-800',
    headerDot: 'bg-pink-500',
  },
  violet: {
    trigger: 'cute-sel-violet',
    activeRow: 'cute-opt-active-violet',
    checkBg: 'bg-gradient-to-br from-violet-600 to-purple-700 text-white',
    headerText: 'text-violet-800',
    headerDot: 'bg-violet-500',
  },
  sky: {
    trigger: 'cute-sel-sky',
    activeRow: 'cute-opt-active-sky',
    checkBg: 'bg-gradient-to-br from-sky-500 to-blue-600 text-white',
    headerText: 'text-sky-800',
    headerDot: 'bg-sky-500',
  },
  amber: {
    trigger: 'cute-sel-amber',
    activeRow: 'cute-opt-active-amber',
    checkBg: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white',
    headerText: 'text-amber-800',
    headerDot: 'bg-amber-500',
  },
  emerald: {
    trigger: 'cute-sel-emerald',
    activeRow: 'cute-opt-active-emerald',
    checkBg: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white',
    headerText: 'text-emerald-800',
    headerDot: 'bg-emerald-500',
  },
};

export const CuteSelect: React.FC<CuteSelectProps> = React.memo(({
  value,
  onChange,
  options,
  placeholder = 'Select',
  menuTitle,
  tone = 'royal',
  size = 'sm',
  align = 'left',
  className = '',
  title,
  disabled = false,
  menuMinWidth = 132,
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    placement: 'down' | 'up';
  }>({ top: 0, left: 0, width: menuMinWidth, maxHeight: 260, placement: 'down' });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const selectedItemRef = useRef<HTMLButtonElement | null>(null);

  const toneCfg = TONE_CLASSES[tone];
  const selectedOpt = options.find((o) => o.value === value);

  const updatePosition = () => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;

    const menuW = Math.min(vw - margin * 2, Math.max(rect.width, menuMinWidth));
    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const estimatedH = Math.min(280, options.length * 36 + (menuTitle ? 34 : 16));
    const placement: 'down' | 'up' =
      spaceBelow >= Math.min(estimatedH, 160) || spaceBelow >= spaceAbove ? 'down' : 'up';

    const maxHeight = Math.max(120, Math.min(280, (placement === 'down' ? spaceBelow : spaceAbove) - 8));
    let left = align === 'center' ? rect.left + rect.width / 2 - menuW / 2 : rect.left;
    if (left + menuW > vw - margin) left = vw - margin - menuW;
    if (left < margin) left = margin;

    const top = placement === 'down' ? rect.bottom + 5 : Math.max(margin, rect.top - 5);
    setCoords({ top, left, width: menuW, maxHeight, placement });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const timer = window.setTimeout(() => {
      selectedItemRef.current?.scrollIntoView({ block: 'nearest' });
    }, 10);
    return () => window.clearTimeout(timer);
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const idx = options.findIndex((o) => o.value === value);
        const nextIdx =
          e.key === 'ArrowDown'
            ? (idx + 1) % options.length
            : (idx - 1 + options.length) % options.length;
        if (options[nextIdx]) onChange(options[nextIdx].value);
      } else if (e.key === 'Enter') {
        setOpen(false);
      }
    };
    const handleScrollOrResize = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open, options, value, onChange]);

  const sizeCls =
    size === 'xs'
      ? 'px-1.5 py-1 text-[10px] rounded-lg gap-0.5'
      : 'px-2 py-1 text-[11px] rounded-xl gap-1';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={title}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`cute-select-trigger ${toneCfg.trigger} ${sizeCls} ${
          align === 'center' ? 'justify-center' : 'justify-between'
        } inline-flex items-center font-extrabold cursor-pointer transition-all select-none disabled:opacity-50 disabled:cursor-not-allowed ${
          open ? 'ring-2 ring-amber-400/70 scale-[1.02]' : ''
        } ${className}`}
      >
        <span className="truncate">{selectedOpt ? selectedOpt.label : placeholder}</span>
        <ChevronDown
          className={`shrink-0 transition-transform duration-200 ${
            size === 'xs' ? 'w-2.5 h-2.5' : 'w-3 h-3'
          } ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              maxHeight: `${coords.maxHeight}px`,
              ...(coords.placement === 'down'
                ? { top: `${coords.top}px` }
                : { bottom: `${window.innerHeight - coords.top}px` }),
              zIndex: 10100,
            }}
            className="cute-select-menu rounded-2xl p-1.5 overflow-y-auto care-scroll animate-pop"
          >
            {menuTitle && (
              <div className="cute-select-menu-title px-2.5 py-1.5 mb-1 flex items-center gap-1.5 border-b border-amber-300/40">
                <span className={`w-2 h-2 rounded-full ${toneCfg.headerDot} shadow-xs`} />
                <span className={`text-[10px] font-extrabold uppercase tracking-wider ${toneCfg.headerText}`}>
                  {menuTitle}
                </span>
              </div>
            )}
            <div className="space-y-0.5">
              {options.map((opt) => {
                const active = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    ref={active ? selectedItemRef : null}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className={`cute-select-option w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left text-xs font-extrabold transition-all cursor-pointer ${
                      active ? toneCfg.activeRow : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate leading-tight">{opt.label}</div>
                      {opt.sublabel && (
                        <div className="text-[10px] font-semibold opacity-70 truncate leading-tight mt-0.5">
                          {opt.sublabel}
                        </div>
                      )}
                    </div>
                    {active && (
                      <span
                        className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 shadow-xs ${toneCfg.checkBg}`}
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </>
  );
});
