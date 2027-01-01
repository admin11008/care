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
    captured: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(ASSISTIVE_POS_KEY, JSON.stringify(orbPos));
    } catch {}
  }, [orbPos]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const handleOrbPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    suppressClickRef.current = false;
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
      captured: false,
    };
  };

  const handleOrbPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    // Generous 12px threshold so thumb taps with slight jitter NEVER get treated as drags!
    if (!st.moved && Math.hypot(dx, dy) < 12) return;
    if (!st.moved) {
      st.moved = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
        st.captured = true;
      } catch {}
    }
    const maxX = Math.max(EDGE_GAP, window.innerWidth - ORB_SIZE - EDGE_GAP);
    const maxY = Math.max(72, window.innerHeight - ORB_SIZE - 80);
    setDraggingXY({
      x: Math.min(maxX, Math.max(EDGE_GAP, st.originX + dx)),
      y: Math.min(maxY, Math.max(72, st.originY + dy)),
    });
  };

  const finishOrbDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const st = dragRef.current;
    if (!st || st.pointerId !== e.pointerId) return;
    if (st.captured) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    }
    const wasMoved = st.moved;
    const finalX = draggingXY?.x ?? st.originX;
    const finalY = draggingXY?.y ?? st.originY;
    dragRef.current = null;
    setDraggingXY(null);

    if (wasMoved) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 250);
      const side: 'left' | 'right' =
        finalX + ORB_SIZE / 2 < window.innerWidth / 2 ? 'left' : 'right';
      const topPct = Math.min(
        80,
        Math.max(12, Math.round(((finalY + ORB_SIZE / 2) / window.innerHeight) * 100))
      );
      setOrbPos({ side, topPct });
    }
  };

  const handleOrbClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    setDrawerOpen((o) => !o);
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
      {/* Draggable iOS-style AssistiveTouch Scope Filters Orb (Portaled to body for reliable mobile taps!) */}
      {createPortal(
        <button
          type="button"
          onClick={handleOrbClick}
          onPointerDown={handleOrbPointerDown}
          onPointerMove={handleOrbPointerMove}
          onPointerUp={finishOrbDrag}
          onPointerCancel={finishOrbDrag}
          style={
            draggingXY
              ? {
                  left: `${draggingXY.x}px`,
                  top: `${draggingXY.y}px`,
                  width: `${ORB_SIZE}px`,
                  height: `${ORB_SIZE}px`,
                  touchAction: 'none',
                  WebkitTapHighlightColor: 'transparent',
                }
              : {
                  [orbPos.side]: `${EDGE_GAP}px`,
                  top: `${orbPos.topPct}%`,
                  transform: 'translateY(-50%)',
                  width: `${ORB_SIZE}px`,
                  height: `${ORB_SIZE}px`,
                  touchAction: 'none',
                  WebkitTapHighlightColor: 'transparent',
                }
          }
          className={`fixed z-[9850] rounded-full flex items-center justify-center border-2 select-none backdrop-blur-md cursor-grab active:cursor-grabbing ${
            draggingXY
              ? 'transition-none scale-115 opacity-100 shadow-2xl'
              : 'transition-all duration-300 ease-[cubic-bezier(0.22,1.35,0.36,1)] opacity-85 hover:opacity-100 hover:scale-110 assistive-orb-glow'
          } ${
            drawerOpen
              ? 'scale-50 opacity-0 pointer-events-none'
              : hasFilter
              ? 'bg-gradient-to-br from-indigo-950/92 via-purple-900/92 to-amber-700/92 border-amber-300 text-amber-100 ring-4 ring-amber-300/30'
              : 'bg-indigo-950/80 hover:bg-indigo-950/95 border-amber-300/85 text-white ring-4 ring-white/25'
          }`}
          title="Scope Filters (Tap to open · Drag anywhere to move)"
          aria-label="Open Scope Filters"
        >
          {/* Subtle inner AssistiveTouch glass ring */}
          <span className="w-8 h-8 rounded-full border border-white/35 bg-white/15 flex items-center justify-center pointer-events-none">
            <SlidersHorizontal className="w-4 h-4 text-amber-200" />
          </span>
          {hasFilter && (
            <span className="pointer-events-none absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-400 border-2 border-indigo-950 text-indigo-950 text-[9px] font-black flex items-center justify-center leading-none shadow-xs">
              {activeChips.length}
            </span>
          )}
        </button>,
        document.body
      )}

      {/* Floating iOS-Style AssistiveTouch Glass Bubble Panel (Spring morphs right from the orb!) */}
      {createPortal(
        <div
          className={`fixed inset-0 z-[9900] flex items-center justify-center p-3 sm:p-5 transition-opacity duration-300 ease-out ${
            drawerOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
          }`}
          aria-hidden={!drawerOpen}
        >
          {/* Soft frosted backdrop */}
          <div
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-indigo-950/45 backdrop-blur-[3px]"
          />

          {/* Morphing AssistiveTouch Glass Menu */}
          <aside
            style={{
              transformOrigin: `${orbPos.side === 'left' ? 'left' : 'right'} ${orbPos.topPct}%`,
              transitionTimingFunction: drawerOpen
                ? 'cubic-bezier(0.22, 1.35, 0.36, 1)'
                : 'cubic-bezier(0.4, 0, 0.8, 0.6)',
            }}
            className={`relative w-[348px] max-w-[94vw] max-h-[82dvh] rounded-[32px] bg-white/92 backdrop-blur-2xl border-2 border-amber-300/90 shadow-[0_24px_70px_rgba(30,27,75,0.45)] flex flex-col overflow-hidden transition-all duration-350 ${
              drawerOpen
                ? 'scale-100 opacity-100 translate-y-0'
                : 'scale-[0.28] opacity-0 translate-y-2 pointer-events-none'
            }`}
          >
            {/* Header with glowing orb emblem */}
            <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b border-amber-300/60 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-full bg-white/15 border border-amber-300/80 flex items-center justify-center shrink-0 shadow-inner">
                  <SlidersHorizontal className="w-4 h-4 text-amber-300" />
                </span>
                <div className="min-w-0">
                  <h3 style={{ color: '#FFFFFF' }} className="text-sm font-black leading-tight truncate">
                    Scope Filters
                  </h3>
                  <p className="text-[10px] font-bold text-amber-200/95 tabular-nums">
                    {filteredCount} member(s)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setHierarchyTagsVisible(!tagsVisible)}
                  className={`h-8 px-2.5 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 border cursor-pointer transition-all hover:scale-105 ${
                    tagsVisible
                      ? 'bg-amber-400 border-amber-200 text-indigo-950 shadow-xs'
                      : 'bg-white/15 border-white/30 text-white hover:bg-white/25'
                  }`}
                  title={tagsVisible ? 'Hide Zion/Age/Group/Unit tags' : 'Show Zion/Age/Group/Unit tags'}
                >
                  {tagsVisible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  <span>{tagsVisible ? 'Tags On' : 'Tags Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-rose-500/80 border border-white/25 text-white flex items-center justify-center cursor-pointer transition-all hover:rotate-90 hover:scale-105"
                  aria-label="Close Filters"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Active Breadcrumb Chips */}
            <div className="px-4 py-2 bg-gradient-to-r from-amber-50/90 via-purple-50/70 to-amber-50/90 border-b border-amber-200/80 flex flex-wrap items-center gap-1.5 shrink-0">
              <span className="px-2.5 py-0.5 rounded-full bg-white border border-purple-200 text-[10px] font-extrabold text-indigo-950 inline-flex items-center gap-1 shadow-xs">
                <Sparkles className="w-3 h-3 text-amber-500" />
                All ({filteredCount})
              </span>
              {activeChips.map((c) => (
                <span
                  key={c.label}
                  className={`px-2.5 py-0.5 rounded-full border text-[10px] font-extrabold shadow-xs ${c.cls}`}
                >
                  {c.value}
                </span>
              ))}
            </div>

            {/* Cute Circular / Pill Orb Filter Grid */}
            <div className="flex-1 overflow-y-auto care-scroll p-3.5 space-y-3.5">
              {rows.length === 0 ? (
                <p className="text-xs font-bold text-slate-500 text-center py-6">
                  No sub-scope filters available for your account.
                </p>
              ) : (
                rows.map((row, rowIdx) => (
                  <div key={row.label} className="space-y-2">
                    <p
                      className={`text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 pl-1 ${row.color}`}
                    >
                      <span className="w-4 h-4 rounded-full bg-purple-100 flex items-center justify-center">
                        <Layers className="w-2.5 h-2.5" />
                      </span>
                      {row.label}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        style={
                          drawerOpen
                            ? { animationDelay: `${Math.min(rowIdx * 40, 120)}ms` }
                            : undefined
                        }
                        onClick={() => row.onSelect('all')}
                        className={`${
                          drawerOpen ? 'assistive-chip' : ''
                        } px-3 py-1.5 rounded-full text-[11px] font-extrabold cursor-pointer flex items-center gap-1.5 transition-transform duration-150 hover:scale-105 active:scale-95 ${
                          row.selected === 'all'
                            ? 'bg-gradient-to-r from-indigo-950 via-purple-900 to-indigo-900 text-amber-50 border-2 border-amber-300 shadow-md ring-2 ring-amber-300/35'
                            : 'bg-white/95 text-indigo-950/85 border border-purple-200 hover:border-amber-400 shadow-xs'
                        }`}
                      >
                        <Sparkles className="w-3 h-3 text-amber-400" />
                        <span>All</span>
                      </button>
                      {row.items.map((item, idx) => {
                        const selected = row.selected === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            style={
                              drawerOpen
                                ? {
                                    animationDelay: `${Math.min(
                                      rowIdx * 40 + (idx + 1) * 24,
                                      340
                                    )}ms`,
                                  }
                                : undefined
                            }
                            onClick={() => row.onSelect(item.id)}
                            className={`${
                              drawerOpen ? 'assistive-chip' : ''
                            } pl-3 pr-1.5 py-1 rounded-full text-[11px] font-extrabold cursor-pointer flex items-center gap-1.5 transition-transform duration-150 hover:scale-105 active:scale-95 ${
                              selected
                                ? 'bg-gradient-to-r from-indigo-950 via-purple-900 to-amber-800 text-amber-50 border-2 border-amber-300 shadow-md ring-2 ring-amber-300/35'
                                : 'bg-white/95 text-indigo-950/90 border border-purple-200 hover:border-amber-400 shadow-xs'
                            }`}
                          >
                            <span>{item.name}</span>
                            <span
                              className={`min-w-[22px] h-[22px] px-1.5 rounded-full text-[9.5px] font-black flex items-center justify-center tabular-nums border ${
                                selected
                                  ? 'bg-amber-400 border-amber-200 text-indigo-950 shadow-inner'
                                  : 'bg-amber-100/90 border-amber-300/80 text-amber-900'
                              }`}
                            >
                              {item.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Rounded Pill Footer Actions */}
            <div className="px-3.5 py-2.5 bg-white/85 backdrop-blur-md border-t border-amber-200/80 flex items-center gap-2 shrink-0">
              {hasFilter && (
                <button
                  type="button"
                  onClick={() => onChange(INITIAL_SCOPE)}
                  className="px-3.5 py-2 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-transform hover:scale-105 active:scale-95"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              )}
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex-1 care-btn-primary py-2 rounded-full text-xs font-extrabold text-white flex items-center justify-center gap-1.5 cursor-pointer transition-transform hover:scale-[1.02] active:scale-95 shadow-md"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                Done · {filteredCount}
              </button>
            </div>
          </aside>
        </div>,
        document.body
      )}
    </>
  );
});
