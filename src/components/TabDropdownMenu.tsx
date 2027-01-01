import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, ChevronRight, X } from 'lucide-react';

export interface TabMenuItem {
  id: string;
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
  active?: boolean;
  onSelect: () => void;
  children?: TabMenuItem[];
  defaultExpanded?: boolean;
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

const DesktopMenuNode: React.FC<{
  item: TabMenuItem;
  depth: number;
  expandedOverride: Record<string, boolean>;
  onToggleExpand: (id: string, currentlyExpanded: boolean) => void;
  onClose: () => void;
}> = ({ item, depth, expandedOverride, onToggleExpand, onClose }) => {
  const hasChildren = Boolean(item.children && item.children.length > 0);
  const isExpanded =
    expandedOverride[item.id] ?? Boolean(item.defaultExpanded || item.active);
  const padLeft = depth === 0 ? 'px-3' : depth === 1 ? 'pl-6 pr-2.5' : 'pl-9 pr-2.5';

  return (
    <div className="space-y-0.5">
      <div
        className={`w-full rounded-xl flex items-center gap-1 transition-all ${
          item.active
            ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-50 border border-amber-400 shadow-xs'
            : 'text-indigo-950 hover:bg-amber-50 border border-transparent hover:border-amber-300'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            item.onSelect();
            onClose();
          }}
          className={`flex-1 min-w-0 ${padLeft} ${
            depth === 0 ? 'py-2' : 'py-1.5'
          } text-left flex items-center justify-between gap-2 cursor-pointer`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {item.icon && (
              <span className={`shrink-0 ${item.active ? 'text-amber-300' : 'text-violet-700'}`}>
                {item.icon}
              </span>
            )}
            <div className="min-w-0">
              <p className={`${depth === 0 ? 'text-xs' : 'text-[11px]'} font-extrabold truncate`}>
                {item.label}
              </p>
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
          {item.active && !hasChildren && (
            <Check className="w-3.5 h-3.5 text-amber-300 shrink-0 stroke-[3]" />
          )}
        </button>

        {hasChildren && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleExpand(item.id, isExpanded);
            }}
            aria-label={isExpanded ? `Collapse ${item.label}` : `Expand ${item.label}`}
            className={`mr-1.5 p-1 rounded-lg transition-colors cursor-pointer shrink-0 ${
              item.active
                ? 'text-amber-200 hover:bg-white/15'
                : 'text-violet-700 hover:bg-amber-100'
            }`}
          >
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      {hasChildren && isExpanded && (
        <div className="space-y-0.5 ml-3 pl-2 border-l-2 border-amber-300/70">
          {item.children!.map((child) => (
            <DesktopMenuNode
              key={child.id}
              item={child}
              depth={depth + 1}
              expandedOverride={expandedOverride}
              onToggleExpand={onToggleExpand}
              onClose={onClose}
            />
          ))}
        </div>
      )}
    </div>
  );
};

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
  const [expandedOverride, setExpandedOverride] = useState<Record<string, boolean>>({});

  const toggleExpand = (id: string, currentlyExpanded: boolean) => {
    setExpandedOverride((prev) => ({ ...prev, [id]: !currentlyExpanded }));
  };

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

  const hasNested = items.some((i) => i.children && i.children.length > 0);
  const width =
    columns === 2
      ? Math.min(390, window.innerWidth - 16)
      : Math.min(hasNested ? 290 : 260, window.innerWidth - 16);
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
        className={`p-1.5 max-h-[68dvh] overflow-y-auto care-scroll ${
          columns === 2 ? 'grid grid-cols-2 gap-1' : 'space-y-0.5'
        }`}
      >
        {items.map((item) => (
          <DesktopMenuNode
            key={item.id}
            item={item}
            depth={0}
            expandedOverride={expandedOverride}
            onToggleExpand={toggleExpand}
            onClose={onClose}
          />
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
  const [expandedOverride, setExpandedOverride] = useState<Record<string, boolean>>({});

  if (!open) return null;

  const hasNested = items.some((i) => i.children && i.children.length > 0);

  const toggleExpand = (id: string, currentlyExpanded: boolean) => {
    setExpandedOverride((prev) => ({ ...prev, [id]: !currentlyExpanded }));
  };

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
        <div
          className={`p-2.5 max-h-[64dvh] overflow-y-auto care-scroll ${
            hasNested ? 'space-y-1.5' : 'grid grid-cols-2 gap-1.5'
          }`}
        >
          {items.map((item) => {
            const hasChildren = Boolean(item.children && item.children.length > 0);
            const isExpanded =
              expandedOverride[item.id] ?? Boolean(item.defaultExpanded || item.active);
            if (!hasChildren) {
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    item.onSelect();
                    onClose();
                  }}
                  className={`w-full px-3 py-2.5 rounded-2xl text-left flex items-center gap-2 border transition-all cursor-pointer ${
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
              );
            }

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-purple-200 bg-purple-50/30 overflow-hidden"
              >
                <div
                  className={`flex items-center justify-between gap-1 ${
                    item.active
                      ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-50'
                      : 'text-indigo-950'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      item.onSelect();
                      onClose();
                    }}
                    className="flex-1 min-w-0 px-3 py-2.5 text-left flex items-center gap-2 cursor-pointer"
                  >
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
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleExpand(item.id, isExpanded)}
                    aria-label={isExpanded ? `Collapse ${item.label}` : `Expand ${item.label}`}
                    className={`mr-2 p-1.5 rounded-xl cursor-pointer ${
                      item.active ? 'bg-white/15 text-amber-200' : 'bg-white text-violet-700 border border-purple-200'
                    }`}
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {isExpanded && (
                  <div className="p-2 space-y-1.5 bg-white border-t border-purple-100">
                    {item.children!.map((child) => (
                      <div key={child.id} className="space-y-1">
                        <button
                          type="button"
                          onClick={() => {
                            child.onSelect();
                            onClose();
                          }}
                          className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 border cursor-pointer text-xs font-extrabold ${
                            child.active
                              ? 'bg-indigo-950 text-amber-100 border-amber-400'
                              : 'bg-amber-50/50 text-indigo-950 border-amber-200 hover:bg-amber-100'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            {child.icon && <span className="shrink-0">{child.icon}</span>}
                            <span className="truncate">{child.label}</span>
                          </span>
                          {child.active && <Check className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                        </button>
                        {child.children && child.children.length > 0 && (
                          <div className="grid grid-cols-2 gap-1 pl-2">
                            {child.children.map((grand) => (
                              <button
                                key={grand.id}
                                type="button"
                                onClick={() => {
                                  grand.onSelect();
                                  onClose();
                                }}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-extrabold text-left truncate cursor-pointer ${
                                  grand.active
                                    ? 'bg-violet-700 text-white border-violet-800'
                                    : 'bg-slate-50 text-indigo-950 border-purple-200 hover:bg-violet-50'
                                }`}
                              >
                                {grand.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
};
