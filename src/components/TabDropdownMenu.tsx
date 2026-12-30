import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';

export interface TabMenuItem {
  id: string;
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
  active?: boolean;
  onSelect: () => void;
}

interface DesktopTabPopoverProps {
  open: boolean;
  anchorRect: DOMRect | null;
  title: string;
  items: TabMenuItem[];
  onClose: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  columns?: 1 | 2;
}

export const DesktopTabPopover: React.FC<DesktopTabPopoverProps> = ({
  open,
  anchorRect,
  title,
  items,
  onClose,
  onMouseEnter,
  onMouseLeave,
  columns = 1,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const timer = window.setTimeout(() => {
      document.addEventListener('mousedown', onDown);
    }, 0);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open || !anchorRect) return null;

  const width = columns === 2 ? Math.min(390, window.innerWidth - 16) : Math.min(260, window.innerWidth - 16);
  const left = Math.min(Math.max(8, anchorRect.left), Math.max(8, window.innerWidth - width - 8));
  const top = Math.min(anchorRect.bottom + 8, window.innerHeight - 120);

  return createPortal(
    <div
      ref={menuRef}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{ position: 'fixed', top: `${top}px`, left: `${left}px`, width: `${width}px` }}
      className="z-[10120] rounded-2xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden animate-pop"
    >
      <div className="px-3.5 py-2 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b border-amber-400/70 flex items-center justify-between">
        <span style={{ color: '#FFFFFF' }} className="text-[11px] font-extrabold uppercase tracking-wider">
          {title}
        </span>
      </div>
      <div
        className={`p-1.5 max-h-[65dvh] overflow-y-auto care-scroll ${
          columns === 2 ? 'grid grid-cols-2 gap-1' : 'space-y-0.5'
        }`}
      >
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              item.onSelect();
              onClose();
            }}
            className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${
              item.active
                ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-50 border border-amber-400 shadow-xs'
                : 'text-indigo-950 hover:bg-amber-50 border border-transparent hover:border-amber-300'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {item.icon && (
                <span className={`shrink-0 ${item.active ? 'text-amber-300' : 'text-violet-700'}`}>
                  {item.icon}
                </span>
              )}
              <div className="min-w-0">
                <p className="text-xs font-extrabold truncate">{item.label}</p>
                {item.sublabel && (
                  <p
                    className={`text-[10px] font-semibold truncate ${
                      item.active ? 'text-amber-200/85' : 'text-slate-500'
                    }`}
                  >
                    {item.sublabel}
                  </p>
                )}
              </div>
            </div>
            {item.active && <Check className="w-3.5 h-3.5 text-amber-300 shrink-0 stroke-[3]" />}
          </button>
        ))}
      </div>
    </div>,
    document.body
  );
};

interface MobileTabSheetProps {
  open: boolean;
  title: string;
  items: TabMenuItem[];
  onClose: () => void;
}

export const MobileTabSheet: React.FC<MobileTabSheetProps> = ({ open, title, items, onClose }) => {
  if (!open) return null;

  return createPortal(
    <div
      className="fixed top-0 left-0 right-0 bottom-[64px] z-[10120] bg-indigo-950/60 flex items-end justify-center p-2.5 sm:p-4 lg:hidden"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden animate-pop">
        <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400 flex items-center justify-between">
          <span style={{ color: '#FFFFFF' }} className="text-sm font-extrabold tracking-wide">
            {title}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 text-white cursor-pointer"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-2.5 max-h-[60dvh] overflow-y-auto care-scroll grid grid-cols-2 gap-1.5">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                item.onSelect();
                onClose();
              }}
              className={`px-3 py-2.5 rounded-2xl text-left flex items-center gap-2 border transition-all cursor-pointer ${
                item.active
                  ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-50 border-amber-400 shadow-sm'
                  : 'bg-purple-50/40 text-indigo-950 border-purple-200 hover:bg-amber-50'
              }`}
            >
              {item.icon && (
                <span className={`shrink-0 ${item.active ? 'text-amber-300' : 'text-violet-700'}`}>
                  {item.icon}
                </span>
              )}
              <span className="text-xs font-extrabold truncate">{item.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
};
