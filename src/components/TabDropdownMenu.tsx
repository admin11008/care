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

interface ActiveFlyout {
  item: TabMenuItem;
  rect: DOMRect;
}

function computeFlyoutPos(parentRect: DOMRect, panelWidth: number, itemCount: number) {
  const estHeight = Math.min(itemCount * 52 + 48, window.innerHeight * 0.68);
  const spaceRight = window.innerWidth - parentRect.right - 8;
  const openLeft = spaceRight < panelWidth && parentRect.left - 8 >= panelWidth;
  const left = openLeft
    ? Math.max(8, parentRect.left - panelWidth - 4)
    : Math.min(parentRect.right + 4, Math.max(8, window.innerWidth - panelWidth - 8));
  const top = Math.min(
    Math.max(8, parentRect.top - 6),
    Math.max(8, window.innerHeight - estHeight - 12)
  );
  return { left, top };
}

const FlyoutPanel: React.FC<{
  title: string;
  items: TabMenuItem[];
  position: { left: number; top: number; width: number };
  columns?: 1 | 2;
  activeChildId: string | null;
  onHoverItem: (item: TabMenuItem, rect: DOMRect) => void;
  onClose: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  panelRef?: React.RefObject<HTMLDivElement | null>;
  zIndexClass: string;
}> = ({
  title,
  items,
  position,
  columns = 1,
  activeChildId,
  onHoverItem,
  onClose,
  onMouseEnter,
  onMouseLeave,
  panelRef,
  zIndexClass,
}) => (
  <div
    ref={panelRef}
    onMouseEnter={onMouseEnter}
    onMouseLeave={onMouseLeave}
    style={{
      position: 'fixed',
      top: `${position.top}px`,
      left: `${position.left}px`,
      width: `${position.width}px`,
    }}
    className={`${zIndexClass} rounded-2xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden animate-pop`}
  >
    <div className="px-3.5 py-2 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b border-amber-400/70 flex items-center justify-between">
      <span style={{ color: '#FFFFFF' }} className="text-[11px] font-extrabold uppercase tracking-wider truncate">
        {title}
      </span>
    </div>
    <div
      className={`p-1.5 max-h-[68dvh] overflow-y-auto care-scroll ${
        columns === 2 ? 'grid grid-cols-2 gap-1' : 'space-y-0.5'
      }`}
    >
      {items.map((item) => {
        const hasChildren = Boolean(item.children && item.children.length > 0);
        const flyoutOpen = activeChildId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onMouseEnter={(e) => {
              onHoverItem(item, e.currentTarget.getBoundingClientRect());
            }}
            onClick={() => {
              item.onSelect();
              onClose();
            }}
            className={`w-full px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${
              item.active
                ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-50 border border-amber-400 shadow-xs'
                : flyoutOpen
                ? 'bg-amber-100/90 text-indigo-950 border border-amber-400'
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
            {hasChildren ? (
              <ChevronRight
                className={`w-3.5 h-3.5 shrink-0 ${
                  item.active ? 'text-amber-300' : flyoutOpen ? 'text-amber-700' : 'text-violet-500'
                }`}
              />
            ) : (
              item.active && <Check className="w-3.5 h-3.5 text-amber-300 shrink-0 stroke-[3]" />
            )}
          </button>
        );
      })}
    </div>
  </div>
);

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
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [flyout1, setFlyout1] = useState<ActiveFlyout | null>(null);
  const [flyout2, setFlyout2] = useState<ActiveFlyout | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current?.contains(e.target as Node)) return;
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

  const rootWidth =
    columns === 2 ? Math.min(390, window.innerWidth - 16) : Math.min(265, window.innerWidth - 16);
  const rootLeft = Math.min(
    Math.max(8, anchorRect.left),
    Math.max(8, window.innerWidth - rootWidth - 8)
  );
  const rootTop = Math.min(anchorRect.bottom + 8, window.innerHeight - 120);

  // Sync live flyout items with current props so active checkmarks stay fresh
  const liveItem1 = flyout1 ? items.find((i) => i.id === flyout1.item.id) || null : null;
  const liveItem2 =
    flyout2 && liveItem1?.children
      ? liveItem1.children.find((i) => i.id === flyout2.item.id) || null
      : null;

  const sub1Width = Math.min(245, window.innerWidth - 16);
  const sub2Width = Math.min(230, window.innerWidth - 16);

  const sub1Pos =
    flyout1 && liveItem1?.children?.length
      ? { ...computeFlyoutPos(flyout1.rect, sub1Width, liveItem1.children.length), width: sub1Width }
      : null;
  const sub2Pos =
    flyout2 && liveItem2?.children?.length
      ? { ...computeFlyoutPos(flyout2.rect, sub2Width, liveItem2.children.length), width: sub2Width }
      : null;

  return createPortal(
    <div ref={containerRef} onMouseEnter={onMouseEnter} onMouseLeave={onMouseLeave}>
      <FlyoutPanel
        title={title}
        items={items}
        position={{ left: rootLeft, top: rootTop, width: rootWidth }}
        columns={columns}
        activeChildId={liveItem1?.id || null}
        zIndexClass="z-[10120]"
        onHoverItem={(item, rect) => {
          if (item.children && item.children.length > 0) {
            setFlyout1({ item, rect });
            setFlyout2(null);
          } else {
            setFlyout1(null);
            setFlyout2(null);
          }
        }}
        onClose={onClose}
      />

      {liveItem1 && liveItem1.children && liveItem1.children.length > 0 && sub1Pos && (
        <FlyoutPanel
          title={liveItem1.label}
          items={liveItem1.children}
          position={sub1Pos}
          activeChildId={liveItem2?.id || null}
          zIndexClass="z-[10121]"
          onHoverItem={(item, rect) => {
            if (item.children && item.children.length > 0) {
              setFlyout2({ item, rect });
            } else {
              setFlyout2(null);
            }
          }}
          onClose={onClose}
        />
      )}

      {liveItem2 && liveItem2.children && liveItem2.children.length > 0 && sub2Pos && (
        <FlyoutPanel
          title={liveItem2.label}
          items={liveItem2.children}
          position={sub2Pos}
          activeChildId={null}
          zIndexClass="z-[10122]"
          onHoverItem={() => {}}
          onClose={onClose}
        />
      )}
    </div>,
    document.body
  );
};

interface MobileTabSheetProps {
  open: boolean;
  title: string;
  items: TabMenuItem[];
  onClose: () => void;
  showOnDesktop?: boolean;
}

export const MobileTabSheet: React.FC<MobileTabSheetProps> = ({
  open,
  title,
  items,
  onClose,
  showOnDesktop = false,
}) => {
  const [expandedOverride, setExpandedOverride] = useState<Record<string, boolean>>({});

  if (!open) return null;

  const hasNested = items.some((i) => i.children && i.children.length > 0);

  const toggleExpand = (id: string, currentlyExpanded: boolean) => {
    setExpandedOverride((prev) => ({ ...prev, [id]: !currentlyExpanded }));
  };

  return createPortal(
    <div
      className={`fixed top-0 left-0 right-0 bottom-[64px] z-[10120] bg-indigo-950/60 flex p-2.5 sm:p-4 ${
        showOnDesktop
          ? 'items-end sm:items-center justify-center sm:bottom-0'
          : 'items-end justify-center lg:hidden'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden animate-pop">
        <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span style={{ color: '#FFFFFF' }} className="text-sm font-extrabold tracking-wide block truncate">
              {title}
            </span>
            <span className="text-[10px] font-semibold text-amber-200/85">
              Tap any option to open
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 text-white cursor-pointer shrink-0"
            aria-label="Close menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div
          className={`p-2.5 max-h-[64dvh] overflow-y-auto care-scroll ${
            hasNested ? 'space-y-1.5' : 'grid grid-cols-2 gap-2'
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
                      : 'bg-purple-50/45 text-indigo-950 border-purple-200 hover:bg-amber-50'
                  }`}
                >
                  {item.icon && (
                    <span className={`shrink-0 ${item.active ? 'text-amber-300' : 'text-violet-700'}`}>
                      {item.icon}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-extrabold truncate block">{item.label}</span>
                    {item.sublabel && (
                      <span
                        className={`text-[9.5px] font-semibold truncate block ${
                          item.active ? 'text-amber-200/85' : 'text-slate-500'
                        }`}
                      >
                        {item.sublabel}
                      </span>
                    )}
                  </div>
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
