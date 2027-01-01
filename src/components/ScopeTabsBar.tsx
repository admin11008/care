import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCare } from '../context/CareContext';
import type { Member } from '../types/care';
import { setHierarchyTagsVisible, useHierarchyTagsVisible } from '../utils/careEvents';
import { getNumberAndCustomName } from '../utils/ordering';
import {
  Eye,
  EyeOff,
  Layers,
  PanelLeftClose,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';

export interface ScopeSelection {
  projectId: string; // 'all' or id
  areaId: string;
  ageId: string;
  groupId: string;
  unitId: string;
}

export const INITIAL_SCOPE: ScopeSelection = {
  projectId: 'all',
  areaId: 'all',
  ageId: 'all',
  groupId: 'all',
  unitId: 'all',
};

export function filterMembersByScope(members: Member[], scope: ScopeSelection): Member[] {
  return members.filter((m) => {
    if (scope.projectId !== 'all' && m.projectId !== scope.projectId) return false;
    if (scope.areaId !== 'all' && m.areaId !== scope.areaId) return false;
    if (scope.ageId !== 'all' && m.ageId !== scope.ageId) return false;
    if (scope.groupId !== 'all' && m.groupId !== scope.groupId) return false;
    if (scope.unitId !== 'all' && m.unitId !== scope.unitId) return false;
    return true;
  });
}

interface ScopeTabsBarProps {
  scope: ScopeSelection;
  onChange: (next: ScopeSelection) => void;
}

const ASSISTIVE_POS_KEY = 'care_scope_assistive_pos';
const ORB_SIZE = 46;
const EDGE_GAP = 10;

interface OrbPos {
  side: 'left' | 'right';
  topPct: number; // 12..80
}

function loadOrbPos(): OrbPos {
  try {
    const raw = localStorage.getItem(ASSISTIVE_POS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as OrbPos;
      if ((p.side === 'left' || p.side === 'right') && typeof p.topPct === 'number') {
        return { side: p.side, topPct: Math.min(80, Math.max(12, p.topPct)) };
      }
    }
  } catch {}
  return { side: 'left', topPct: 48 };
}

export const ScopeTabsBar: React.FC<ScopeTabsBarProps> = React.memo(({ scope, onChange }) => {
  const { scopedHierarchy } = useCare();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const tagsVisible = useHierarchyTagsVisible();

  // Draggable iOS-style AssistiveTouch orb state
  const [orbPos, setOrbPos] = useState<OrbPos>(loadOrbPos);
  const [draggingXY, setDraggingXY] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(ASSISTIVE_POS_KEY, JSON.stringify(orbPos));
    } catch {}
  }, [orbPos]);

  const handleOrbPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handleOrbPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.moved && Math.hypot(dx, dy) < 6) return;
    st.moved = true;
    const maxX = Math.max(EDGE_GAP, window.innerWidth - ORB_SIZE - EDGE_GAP);
    const maxY = Math.max(72, window.innerHeight - ORB_SIZE - 80);
    setDraggingXY({
      x: Math.min(maxX, Math.max(EDGE_GAP, st.originX + dx)),
      y: Math.min(maxY, Math.max(72, st.originY + dy)),
    });
  };

  const handleOrbPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    const wasMoved = st.moved;
    const finalX = draggingXY?.x ?? st.originX;
    const finalY = draggingXY?.y ?? st.originY;
    dragRef.current = null;
    setDraggingXY(null);

    if (wasMoved) {
      const side: 'left' | 'right' =
        finalX + ORB_SIZE / 2 < window.innerWidth / 2 ? 'left' : 'right';
      const topPct = Math.min(
        80,
        Math.max(12, Math.round(((finalY + ORB_SIZE / 2) / window.innerHeight) * 100))
      );
      setOrbPos({ side, topPct });
    } else {
      setDrawerOpen((o) => !o);
    }
  };

  const counts = useMemo(() => {
    const p = new Map<string, number>();
    const a = new Map<string, number>();
    const ag = new Map<string, number>();
    const g = new Map<string, number>();
    const u = new Map<string, number>();
    for (const m of scopedHierarchy.members) {
      p.set(m.projectId, (p.get(m.projectId) || 0) + 1);
      a.set(m.areaId, (a.get(m.areaId) || 0) + 1);
      ag.set(m.ageId, (ag.get(m.ageId) || 0) + 1);
      g.set(m.groupId, (g.get(m.groupId) || 0) + 1);
      u.set(m.unitId, (u.get(m.unitId) || 0) + 1);
    }
    return { p, a, ag, g, u };
  }, [scopedHierarchy.members]);

  const filteredCount = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope).length,
    [scopedHierarchy.members, scope]
  );

  const visibleProjects = scopedHierarchy.projects;
  const effectiveProjectId =
    scope.projectId !== 'all'
      ? scope.projectId
      : visibleProjects.length === 1
      ? visibleProjects[0].id
      : 'all';

  const visibleAreas = scopedHierarchy.areas.filter(
    (a) => effectiveProjectId === 'all' || a.projectId === effectiveProjectId
  );
  const effectiveAreaId =
    scope.areaId !== 'all'
      ? scope.areaId
      : visibleAreas.length === 1 && effectiveProjectId !== 'all'
      ? visibleAreas[0].id
      : 'all';

  const visibleAges = scopedHierarchy.ages.filter(
    (ag) =>
      (effectiveProjectId === 'all' || ag.projectId === effectiveProjectId) &&
      (effectiveAreaId === 'all' || ag.areaId === effectiveAreaId)
  );
  const effectiveAgeId =
    scope.ageId !== 'all'
      ? scope.ageId
      : visibleAges.length === 1 && effectiveAreaId !== 'all'
      ? visibleAges[0].id
      : 'all';

  const visibleGroups = scopedHierarchy.groups.filter(
    (g) =>
      (effectiveProjectId === 'all' || g.projectId === effectiveProjectId) &&
      (effectiveAreaId === 'all' || g.areaId === effectiveAreaId) &&
      (effectiveAgeId === 'all' || g.ageId === effectiveAgeId)
  );
  const effectiveGroupId =
    scope.groupId !== 'all'
      ? scope.groupId
      : visibleGroups.length === 1 && effectiveAgeId !== 'all'
      ? visibleGroups[0].id
      : 'all';

  const visibleUnits = scopedHierarchy.units.filter(
    (u) =>
      (effectiveProjectId === 'all' || u.projectId === effectiveProjectId) &&
      (effectiveAreaId === 'all' || u.areaId === effectiveAreaId) &&
      (effectiveAgeId === 'all' || u.ageId === effectiveAgeId) &&
      (effectiveGroupId === 'all' || u.groupId === effectiveGroupId)
  );

  const rows: {
    label: string;
    color: string;
    items: { id: string; name: string; count: number }[];
    selected: string;
    onSelect: (id: string) => void;
  }[] = [];

  if (visibleProjects.length > 1) {
    rows.push({
      label: 'Main Zion',
      color: 'text-pink-700',
      items: visibleProjects.map((p) => ({
        id: p.id,
        name: p.name,
        count: counts.p.get(p.id) || 0,
      })),
      selected: scope.projectId,
      onSelect: (id) =>
        onChange({ projectId: id, areaId: 'all', ageId: 'all', groupId: 'all', unitId: 'all' }),
    });
  }

  if (
    effectiveProjectId !== 'all' &&
    (visibleAreas.length > 1 || (visibleAreas.length === 1 && scope.projectId !== 'all'))
  ) {
    rows.push({
      label: 'Zion',
      color: 'text-violet-700',
      items: visibleAreas.map((a) => ({
        id: a.id,
        name: a.name,
        count: counts.a.get(a.id) || 0,
      })),
      selected: scope.areaId,
      onSelect: (id) =>
        onChange({ ...scope, areaId: id, ageId: 'all', groupId: 'all', unitId: 'all' }),
    });
  }

  if (
    effectiveAreaId !== 'all' &&
    (visibleAges.length > 1 || (visibleAges.length === 1 && scope.areaId !== 'all'))
  ) {
    rows.push({
      label: 'Age',
      color: 'text-sky-700',
      items: visibleAges.map((ag) => ({
        id: ag.id,
        name: ag.name,
        count: counts.ag.get(ag.id) || 0,
      })),
      selected: scope.ageId,
      onSelect: (id) => onChange({ ...scope, ageId: id, groupId: 'all', unitId: 'all' }),
    });
  }

  if (
    effectiveAgeId !== 'all' &&
    (visibleGroups.length > 1 || (visibleGroups.length === 1 && scope.ageId !== 'all'))
  ) {
    rows.push({
      label: 'Group',
      color: 'text-amber-700',
      items: visibleGroups.map((g) => ({
        id: g.id,
        name: getNumberAndCustomName(g, 'group').compactLabel,
        count: counts.g.get(g.id) || 0,
      })),
      selected: scope.groupId,
      onSelect: (id) => onChange({ ...scope, groupId: id, unitId: 'all' }),
    });
  }

  if (
    effectiveGroupId !== 'all' &&
    (visibleUnits.length > 1 ||
      (visibleUnits.length === 1 && (scope.groupId !== 'all' || rows.length === 0)))
  ) {
    rows.push({
      label: 'Unit',
      color: 'text-emerald-700',
      items: visibleUnits.map((u) => ({
        id: u.id,
        name: getNumberAndCustomName(u, 'unit').compactLabel,
        count: counts.u.get(u.id) || 0,
      })),
      selected: scope.unitId,
      onSelect: (id) => onChange({ ...scope, unitId: id }),
    });
  }

  const activeChips: { label: string; value: string; cls: string }[] = [];
  if (scope.projectId !== 'all') {
    const n = visibleProjects.find((x) => x.id === scope.projectId)?.name;
    if (n) activeChips.push({ label: 'Main', value: n, cls: 'bg-pink-50 border-pink-300 text-pink-800' });
  }
  if (scope.areaId !== 'all') {
    const n = visibleAreas.find((x) => x.id === scope.areaId)?.name;
    if (n) activeChips.push({ label: 'Zion', value: n, cls: 'bg-violet-50 border-violet-300 text-violet-800' });
  }
  if (scope.ageId !== 'all') {
    const n = visibleAges.find((x) => x.id === scope.ageId)?.name;
    if (n) activeChips.push({ label: 'Age', value: n, cls: 'bg-sky-50 border-sky-300 text-sky-800' });
  }
  if (scope.groupId !== 'all') {
    const g = visibleGroups.find((x) => x.id === scope.groupId);
    if (g) activeChips.push({ label: 'Grp', value: getNumberAndCustomName(g, 'group').compactLabel, cls: 'bg-amber-50 border-amber-400 text-amber-900' });
  }
  if (scope.unitId !== 'all') {
    const u = visibleUnits.find((x) => x.id === scope.unitId);
    if (u) activeChips.push({ label: 'Unit', value: getNumberAndCustomName(u, 'unit').compactLabel, cls: 'bg-emerald-50 border-emerald-400 text-emerald-800' });
  }

  const hasFilter = activeChips.length > 0;

  return (
    <>
      {/* Draggable iOS-style AssistiveTouch Scope Filters Orb */}
      <button
        type="button"
        onPointerDown={handleOrbPointerDown}
        onPointerMove={handleOrbPointerMove}
        onPointerUp={handleOrbPointerUp}
        onPointerCancel={handleOrbPointerUp}
        style={
          draggingXY
            ? {
                left: `${draggingXY.x}px`,
                top: `${draggingXY.y}px`,
                width: `${ORB_SIZE}px`,
                height: `${ORB_SIZE}px`,
                touchAction: 'none',
              }
            : {
                [orbPos.side]: `${EDGE_GAP}px`,
                top: `${orbPos.topPct}%`,
                transform: 'translateY(-50%)',
                width: `${ORB_SIZE}px`,
                height: `${ORB_SIZE}px`,
                touchAction: 'none',
              }
        }
        className={`fixed z-[60] rounded-full flex items-center justify-center border-2 shadow-xl cursor-grab active:cursor-grabbing select-none backdrop-blur-md ${
          draggingXY ? 'transition-none scale-110 opacity-100' : 'transition-all duration-300 ease-out opacity-80 hover:opacity-100 hover:scale-105'
        } ${
          drawerOpen
            ? 'scale-75 opacity-0 pointer-events-none'
            : hasFilter
            ? 'bg-gradient-to-br from-indigo-950/90 via-purple-900/90 to-amber-700/90 border-amber-300 text-amber-100 ring-4 ring-amber-300/25'
            : 'bg-indigo-950/75 hover:bg-indigo-950/90 border-amber-300/80 text-white ring-4 ring-white/25'
        }`}
        title="Scope Filters (Tap to open · Drag anywhere to move)"
        aria-label="Open Scope Filters"
      >
        {/* Subtle inner AssistiveTouch glass ring */}
        <span className="w-8 h-8 rounded-full border border-white/35 bg-white/15 flex items-center justify-center">
          <SlidersHorizontal className="w-4 h-4 text-amber-200" />
        </span>
        {hasFilter && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 border-2 border-indigo-950 text-indigo-950 text-[9px] font-black flex items-center justify-center leading-none shadow-xs">
            {activeChips.length}
          </span>
        )}
      </button>

      {/* Smooth Slide-Over Side Drawer (GPU translate-x + backdrop fade!) */}
      {createPortal(
        <div
          className={`fixed inset-0 z-[9900] flex justify-start transition-opacity duration-300 ease-out ${
            drawerOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
          aria-hidden={!drawerOpen}
        >
          {/* Backdrop */}
          <div
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-indigo-950/50 backdrop-blur-[1px]"
          />

          {/* Sliding Panel */}
          <aside
            className={`relative w-[310px] max-w-[90vw] h-full bg-[#faf6ee] border-r-2 border-amber-400 shadow-2xl flex flex-col transform transition-transform duration-300 ease-out ${
              drawerOpen ? 'translate-x-0' : '-translate-x-full'
            }`}
          >
            <div className="px-4 py-3.5 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400 flex items-center justify-between shrink-0">
              <div>
                <h3 style={{ color: '#FFFFFF' }} className="text-sm font-extrabold flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-amber-300" />
                  Scope Filters
                </h3>
                <p className="text-[10px] font-bold text-amber-200">
                  Showing {filteredCount} member(s)
                </p>
              </div>
              <div className="flex items-center gap-1">
                {hasFilter && (
                  <button
                    type="button"
                    onClick={() => onChange(INITIAL_SCOPE)}
                    className="px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-amber-100 text-[10px] font-extrabold cursor-pointer"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                  aria-label="Hide Filters"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto care-scroll p-3.5 space-y-4">
              {/* Active filter summary + Tags Show/Hide toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-amber-300/60">
                <div className="flex flex-wrap items-center gap-1">
                  {activeChips.length === 0 ? (
                    <span className="px-2 py-0.5 rounded-lg bg-purple-50 border border-purple-200 text-[10px] font-extrabold text-indigo-900 inline-flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-amber-500" />
                      All ({filteredCount})
                    </span>
                  ) : (
                    activeChips.map((c) => (
                      <span
                        key={c.label}
                        className={`px-2 py-0.5 rounded-lg border text-[10px] font-extrabold ${c.cls}`}
                      >
                        {c.value}
                      </span>
                    ))
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setHierarchyTagsVisible(!tagsVisible)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold inline-flex items-center gap-1 border cursor-pointer transition-all shrink-0 ${
                    tagsVisible
                      ? 'bg-violet-100 border-violet-400 text-violet-900'
                      : 'bg-white border-purple-200 text-slate-600 hover:border-amber-400'
                  }`}
                  title={tagsVisible ? 'Hide Zion/Age/Group/Unit tags' : 'Show Zion/Age/Group/Unit tags'}
                >
                  {tagsVisible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  <span>{tagsVisible ? 'Tags On' : 'Tags Off'}</span>
                </button>
              </div>

              {rows.length === 0 ? (
                <p className="text-xs font-bold text-slate-500 text-center py-6">
                  No sub-scope filters available for your account.
                </p>
              ) : (
                rows.map((row) => (
                  <div key={row.label} className="space-y-2">
                    <p
                      className={`text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1 ${row.color}`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      {row.label}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => row.onSelect('all')}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                          row.selected === 'all'
                            ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-50 border border-amber-400 shadow-xs'
                            : 'bg-white text-indigo-950/80 border border-purple-200 hover:border-amber-400'
                        }`}
                      >
                        <Sparkles className="w-3 h-3 text-amber-400" />
                        All
                      </button>
                      {row.items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => row.onSelect(item.id)}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                            row.selected === item.id
                              ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-50 border border-amber-400 shadow-xs'
                              : 'bg-white text-indigo-950/80 border border-purple-200 hover:border-amber-400'
                          }`}
                        >
                          <span>{item.name}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold border tabular-nums ${
                              row.selected === item.id
                                ? 'bg-amber-400/25 border-amber-300/70 text-amber-100'
                                : 'bg-amber-100/80 border-amber-400/80 text-amber-900'
                            }`}
                          >
                            {item.count}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-3 bg-white border-t-2 border-amber-400/60 flex items-center gap-2 shrink-0">
              {hasFilter && (
                <button
                  type="button"
                  onClick={() => onChange(INITIAL_SCOPE)}
                  className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              )}
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex-1 care-btn-primary py-2 rounded-xl text-xs font-extrabold text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Done ({filteredCount})
              </button>
            </div>
          </aside>
        </div>,
        document.body
      )}
    </>
  );
});
