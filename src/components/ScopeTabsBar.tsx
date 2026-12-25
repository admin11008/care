import React from 'react';
import { useCare } from '../context/CareContext';
import type { Member } from '../types/care';
import { Layers, Sparkles } from 'lucide-react';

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

export const ScopeTabsBar: React.FC<ScopeTabsBarProps> = ({ scope, onChange }) => {
  const { scopedHierarchy } = useCare();

  const visibleProjects = scopedHierarchy.projects;
  const visibleAreas = scopedHierarchy.areas.filter(
    (a) => scope.projectId === 'all' || a.projectId === scope.projectId
  );
  const visibleAges = scopedHierarchy.ages.filter(
    (ag) =>
      (scope.projectId === 'all' || ag.projectId === scope.projectId) &&
      (scope.areaId === 'all' || ag.areaId === scope.areaId)
  );
  const visibleGroups = scopedHierarchy.groups.filter(
    (g) =>
      (scope.projectId === 'all' || g.projectId === scope.projectId) &&
      (scope.areaId === 'all' || g.areaId === scope.areaId) &&
      (scope.ageId === 'all' || g.ageId === scope.ageId)
  );
  const visibleUnits = scopedHierarchy.units.filter(
    (u) =>
      (scope.projectId === 'all' || u.projectId === scope.projectId) &&
      (scope.areaId === 'all' || u.areaId === scope.areaId) &&
      (scope.ageId === 'all' || u.ageId === scope.ageId) &&
      (scope.groupId === 'all' || u.groupId === scope.groupId)
  );

  // Build rows only for levels that have > 1 option (so a Unit Leader with 1 unit doesn't see clutter,
  // while a Group Leader sees their Units as instant tabs + "All"!)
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
      label: 'Project',
      color: 'text-pink-600',
      activeClass: 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-md shadow-pink-200',
      items: visibleProjects.map((p) => ({
        id: p.id,
        name: p.name,
        count: scopedHierarchy.members.filter((m) => m.projectId === p.id).length,
      })),
      selected: scope.projectId,
      onSelect: (id) =>
        onChange({ projectId: id, areaId: 'all', ageId: 'all', groupId: 'all', unitId: 'all' }),
    });
  }

  if (visibleAreas.length > 1) {
    rows.push({
      label: 'Area',
      color: 'text-violet-600',
      activeClass: 'bg-gradient-to-r from-violet-500 to-purple-500 text-white shadow-md shadow-violet-200',
      items: visibleAreas.map((a) => ({
        id: a.id,
        name: a.name,
        count: scopedHierarchy.members.filter((m) => m.areaId === a.id).length,
      })),
      selected: scope.areaId,
      onSelect: (id) =>
        onChange({ ...scope, areaId: id, ageId: 'all', groupId: 'all', unitId: 'all' }),
    });
  }

  if (visibleAges.length > 1) {
    rows.push({
      label: 'Age',
      color: 'text-blue-600',
      activeClass: 'bg-gradient-to-r from-blue-500 to-indigo-500 text-white shadow-md shadow-blue-200',
      items: visibleAges.map((ag) => ({
        id: ag.id,
        name: ag.name,
        count: scopedHierarchy.members.filter((m) => m.ageId === ag.id).length,
      })),
      selected: scope.ageId,
      onSelect: (id) => onChange({ ...scope, ageId: id, groupId: 'all', unitId: 'all' }),
    });
  }

  if (visibleGroups.length > 1) {
    rows.push({
      label: 'Group',
      color: 'text-amber-600',
      activeClass: 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-md shadow-amber-200',
      items: visibleGroups.map((g) => ({
        id: g.id,
        name: g.name,
        count: scopedHierarchy.members.filter((m) => m.groupId === g.id).length,
      })),
      selected: scope.groupId,
      onSelect: (id) => onChange({ ...scope, groupId: id, unitId: 'all' }),
    });
  }

  if (visibleUnits.length > 1 || (visibleUnits.length === 1 && rows.length === 0)) {
    rows.push({
      label: 'Unit',
      color: 'text-emerald-600',
      activeClass: 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-md shadow-emerald-200',
      items: visibleUnits.map((u) => ({
        id: u.id,
        name: u.name,
        count: scopedHierarchy.members.filter((m) => m.unitId === u.id).length,
      })),
      selected: scope.unitId,
      onSelect: (id) => onChange({ ...scope, unitId: id }),
    });
  }

  if (rows.length === 0) return null;

  return (
    <div className="care-card rounded-2xl p-3 space-y-2.5">
      {rows.map((row) => (
        <div key={row.label} className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          <span
            className={`text-[11px] font-extrabold uppercase tracking-wider shrink-0 flex items-center gap-1 ${row.color}`}
          >
            <Layers className="w-3 h-3" />
            {row.label}
          </span>
          <button
            type="button"
            onClick={() => row.onSelect('all')}
            className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              row.selected === 'all'
                ? row.activeClass
                : 'bg-white text-slate-600 border border-purple-100 hover:border-pink-200'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            All
          </button>
          {row.items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => row.onSelect(item.id)}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                row.selected === item.id
                  ? row.activeClass
                  : 'bg-white text-slate-600 border border-purple-100 hover:border-pink-200'
              }`}
            >
              <span>{item.name}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                  row.selected === item.id
                    ? 'bg-white/25 text-white'
                    : 'bg-purple-50 text-purple-600'
                }`}
              >
                {item.count}
              </span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
};
