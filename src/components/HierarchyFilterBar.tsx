import React from 'react';
import { X } from 'lucide-react';

export interface MiniHierarchyFilter {
  age: string;
  group: string;
  unit: string;
}

export const EMPTY_MINI_FILTER: MiniHierarchyFilter = { age: '', group: '', unit: '' };

interface HierarchyFilterBarProps {
  value: MiniHierarchyFilter;
  onChange: (next: MiniHierarchyFilter) => void;
  options: { ages: string[]; groups: string[]; units: string[] };
  selectedCount: number;
  allSelected: boolean;
  onToggleSelectAll: () => void;
  onClearSelection: () => void;
}

/**
 * Compact Age / Group (1..10) / Unit (1..3) filter dropdowns + Select All / count bar
 * shared across Attendance, Tithe, Preaching, Visit & Academy views.
 */
export const HierarchyFilterBar: React.FC<HierarchyFilterBarProps> = ({
  value,
  onChange,
  options,
  selectedCount,
  allSelected,
  onToggleSelectAll,
  onClearSelection,
}) => {
  const hasAny = Boolean(value.age || value.group || value.unit);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-400/80 text-[11px] font-extrabold text-indigo-950 cursor-pointer">
        <input
          type="checkbox"
          checked={allSelected}
          onChange={onToggleSelectAll}
          className="w-3.5 h-3.5 accent-amber-500 cursor-pointer"
        />
        <span>{selectedCount > 0 ? `Selected (${selectedCount})` : 'Select All'}</span>
      </label>
      {selectedCount > 0 && (
        <button
          type="button"
          onClick={onClearSelection}
          className="px-2 py-1.5 rounded-xl bg-slate-100 border border-slate-400 text-[10px] font-extrabold text-slate-800 cursor-pointer hover:bg-slate-200"
        >
          Clear Sel
        </button>
      )}
      {options.ages.length > 1 && (
        <select
          value={value.age}
          onChange={(e) => onChange({ ...value, age: e.target.value })}
          className="px-2 py-1.5 rounded-xl bg-sky-50 border border-sky-300 text-[11px] font-extrabold text-sky-900 outline-none cursor-pointer"
          title="Filter by Age"
        >
          <option value="">Age: All</option>
          {options.ages.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      )}
      {options.groups.length > 1 && (
        <select
          value={value.group}
          onChange={(e) => onChange({ ...value, group: e.target.value })}
          className="px-2 py-1.5 rounded-xl bg-amber-50 border border-amber-400 text-[11px] font-extrabold text-amber-900 outline-none cursor-pointer"
          title="Filter by Group"
        >
          <option value="">Grp: All</option>
          {options.groups.map((g) => (
            <option key={g} value={g}>
              Grp {g}
            </option>
          ))}
        </select>
      )}
      {options.units.length > 1 && (
        <select
          value={value.unit}
          onChange={(e) => onChange({ ...value, unit: e.target.value })}
          className="px-2 py-1.5 rounded-xl bg-emerald-50 border border-emerald-400 text-[11px] font-extrabold text-emerald-900 outline-none cursor-pointer"
          title="Filter by Unit"
        >
          <option value="">Unit: All</option>
          {options.units.map((u) => (
            <option key={u} value={u}>
              Unit {u}
            </option>
          ))}
        </select>
      )}
      {hasAny && (
        <button
          type="button"
          onClick={() => onChange(EMPTY_MINI_FILTER)}
          className="px-2 py-1.5 rounded-xl bg-rose-50 border border-rose-300 text-[10px] font-extrabold text-rose-700 inline-flex items-center gap-0.5 cursor-pointer"
        >
          <X className="w-3 h-3" /> Reset
        </button>
      )}
    </div>
  );
};
