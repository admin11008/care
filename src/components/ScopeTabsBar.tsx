import React, { useMemo, useState } from 'react';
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

export const ScopeTabsBar: React.FC<ScopeTabsBarProps> = React.memo(({ scope, onChange }) => {
  const { scopedHierarchy } = useCare();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const tagsVisible = useHierarchyTagsVisible();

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
      {/* Sleek Compact 1-Line Trigger Bar (Saves huge screen height!) */}
      <div className="care-card rounded-2xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {rows.length > 0 && (
            <button
              type="button"
              onClick={() => setDrawerOpen((o) => !o)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                drawerOpen || hasFilter
                  ? 'care-btn-primary text-white'
                  : 'bg-purple-50 hover:bg-amber-50 border border-amber-400/70 text-indigo-950'
              }`}
              title="Show / Hide Zion, Age, Group & Unit side filter panel"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-300" />
              <span>{drawerOpen ? 'Hide Filters' : 'Filters'}</span>
              {hasFilter && (
                <span className="px-1.5 rounded-full bg-amber-300 text-indigo-950 text-[10px] font-extrabold">
                  {activeChips.length}
                </span>
              )}
            </button>
          )}

          {activeChips.length === 0 ? (
            <span className="px-2.5 py-1 rounded-xl bg-purple-50 border border-purple-200 text-[11px] font-extrabold text-indigo-900 inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-500" />
              All Members ({filteredCount})
            </span>
          ) : (
            <>
              {activeChips.map((c) => (
                <span
                  key={c.label}
                  className={`px-2 py-0.5 rounded-lg border text-[11px] font-extrabold ${c.cls}`}
                >
                  {c.value}
                </span>
              ))}
              <span className="px-2 py-0.5 rounded-lg bg-indigo-950 text-amber-100 text-[10px] font-extrabold tabular-nums">
                {filteredCount}
              </span>
              <button
                type="button"
                onClick={() => onChange(INITIAL_SCOPE)}
                className="px-2 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                title="Clear all scope filters"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                Reset
              </button>
            </>
          )}
        </div>

        {/* Global Show/Hide Toggle for Member Hierarchy Badges (Nellore | AF | G3 | U1) */}
        <button
          type="button"
          onClick={() => setHierarchyTagsVisible(!tagsVisible)}
          className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1 border cursor-pointer transition-all shrink-0 ${
            tagsVisible
              ? 'bg-violet-100 border-violet-400 text-violet-900'
              : 'bg-white border-purple-200 text-slate-600 hover:border-amber-400'
          }`}
          title={tagsVisible ? 'Hide Zion/Age/Group/Unit tags under names' : 'Show Zion/Age/Group/Unit tags under names'}
        >
          {tagsVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>Tags</span>
        </button>
      </div>

      {/* Side Slide-Over Drawer (Show/Hide Easy Access Panel) */}
      {drawerOpen &&
        rows.length > 0 &&
        createPortal(
          <div
            className="fixed inset-0 z-[9900] bg-indigo-950/50 flex justify-start"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDrawerOpen(false);
            }}
          >
            <aside className="w-[310px] max-w-[90vw] h-full bg-[#faf6ee] border-r-2 border-amber-400 shadow-2xl flex flex-col animate-pop">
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
                {rows.map((row) => (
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
                ))}
              </div>

              <div className="p-3 bg-white border-t-2 border-amber-400/60 shrink-0">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="w-full care-btn-primary py-2.5 rounded-xl text-xs font-extrabold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  Done ({filteredCount} Members)
                </button>
              </div>
            </aside>
          </div>,
          document.body
        )}
    </>
  );
});
