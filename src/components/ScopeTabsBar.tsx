import React, { useMemo } from 'react';
import { useCare } from '../context/CareContext';
import type { Member } from '../types/care';
import { Layers, Sparkles } from 'lucide-react';
import { getNumberAndCustomName } from '../utils/ordering';
import { AutoScrollStrip } from './AutoScrollStrip';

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

  // Single-pass O(N) member count maps (zero repeated .filter() per pill!)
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

  // Effective parent filters: if a level has only 1 permitted item, it acts as implicitly selected
  // so leaders (e.g. Group Leader with 1 Project/Area/Age/Group) jump straight to their Units!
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

  // Progressive cascading rows:
  // - Only show a child level row AFTER its parent is narrowed down (either explicitly selected, or only 1 option exists).
  // - Selecting a parent automatically sets children to 'all' so all permitted members under that parent are shown immediately!
  const rows: {
    label: string;
    color: string;
    activeClass: string;
    items: { id: string; name: string; count: number }[];
    selected: string;
    onSelect: (id: string) => void;
  }[] = [];

  if (visibleProjects.length > 1) {
    rows.push({
      label: 'Main Zion',
      color: 'text-pink-600',
      activeClass: 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-md shadow-pink-200',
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

  const showAreaRow =
    effectiveProjectId !== 'all' &&
    (visibleAreas.length > 1 || (visibleAreas.length === 1 && scope.projectId !== 'all'));

  if (showAreaRow) {
    rows.push({
      label: 'Zion',
      color: 'text-violet-600',
      activeClass:
        'bg-gradient-to-r from-violet-500 to-purple-500 text-white shadow-md shadow-violet-200',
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

  const showAgeRow =
    effectiveAreaId !== 'all' &&
    (visibleAges.length > 1 || (visibleAges.length === 1 && scope.areaId !== 'all'));

  if (showAgeRow) {
    rows.push({
      label: 'Age',
      color: 'text-blue-600',
      activeClass: 'bg-gradient-to-r from-blue-500 to-indigo-500 text-white shadow-md shadow-blue-200',
      items: visibleAges.map((ag) => ({
        id: ag.id,
        name: ag.name,
        count: counts.ag.get(ag.id) || 0,
      })),
      selected: scope.ageId,
      onSelect: (id) => onChange({ ...scope, ageId: id, groupId: 'all', unitId: 'all' }),
    });
  }

  const showGroupRow =
    effectiveAgeId !== 'all' &&
    (visibleGroups.length > 1 || (visibleGroups.length === 1 && scope.ageId !== 'all'));

  if (showGroupRow) {
    rows.push({
      label: 'Group',
      color: 'text-amber-600',
      activeClass:
        'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-md shadow-amber-200',
      items: visibleGroups.map((g) => ({
        id: g.id,
        name: getNumberAndCustomName(g, 'group').compactLabel,
        count: counts.g.get(g.id) || 0,
      })),
      selected: scope.groupId,
      onSelect: (id) => onChange({ ...scope, groupId: id, unitId: 'all' }),
    });
  }

  const showUnitRow =
    effectiveGroupId !== 'all' &&
    (visibleUnits.length > 1 ||
      (visibleUnits.length === 1 && (scope.groupId !== 'all' || rows.length === 0)));

  if (showUnitRow) {
    rows.push({
      label: 'Unit',
      color: 'text-emerald-600',
      activeClass:
        'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-md shadow-emerald-200',
      items: visibleUnits.map((u) => ({
        id: u.id,
        name: getNumberAndCustomName(u, 'unit').compactLabel,
        count: counts.u.get(u.id) || 0,
      })),
      selected: scope.unitId,
      onSelect: (id) => onChange({ ...scope, unitId: id }),
    });
  }

  if (rows.length === 0) return null;

  return (
    <div className="care-card rounded-2xl p-3 space-y-2.5">
      {rows.map((row) => (
        <AutoScrollStrip key={row.label} className="flex items-center gap-2">
          <span
            className={`text-[11px] font-extrabold uppercase tracking-wider shrink-0 flex items-center gap-1 min-w-[60px] ${row.color}`}
          >
            <Layers className="w-3 h-3" />
            {row.label}
          </span>
          <button
            type="button"
            onClick={() => row.onSelect('all')}
            className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              row.selected === 'all'
                ? 'bg-gradient-to-r from-indigo-950 via-purple-900 to-indigo-900 text-amber-50 border border-amber-400/75 shadow-sm'
                : 'bg-white text-indigo-950/75 border border-amber-300/50 hover:border-amber-500/70'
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
              className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                row.selected === item.id
                  ? 'bg-gradient-to-r from-indigo-950 via-purple-900 to-indigo-900 text-amber-50 border border-amber-400/75 shadow-sm'
                  : 'bg-white text-indigo-950/75 border border-amber-300/50 hover:border-amber-500/70'
              }`}
            >
              <span>{item.name}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                  row.selected === item.id
                    ? 'bg-amber-400/25 border-amber-300/70 text-amber-100'
                    : 'bg-amber-100/80 border-amber-400/80 text-amber-900'
                }`}
              >
                {item.count}
              </span>
            </button>
          ))}
        </AutoScrollStrip>
      ))}
    </div>
  );
});
