import React from 'react';
import { X } from 'lucide-react';
import { CuteSelect } from './CuteSelect';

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
 * Compact Age / Group (1..10) / Unit (1..3) cute dropdown filters + Select All / count bar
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
        <CuteSelect
          value={value.age}
          onChange={(v) => onChange({ ...value, age: v })}
          tone="sky"
          menuTitle="Filter Age"
          options={[
            { value: '', label: 'Age: All' },
            ...options.ages.map((a) => ({ value: a, label: a })),
          ]}
        />
      )}
      {options.groups.length > 1 && (
        <CuteSelect
          value={value.group}
          onChange={(v) => onChange({ ...value, group: v })}
          tone="amber"
          menuTitle="Filter Group"
          options={[
            { value: '', label: 'Grp: All' },
            ...options.groups.map((g) => ({ value: g, label: `Grp ${g}`, sublabel: `Group ${g}` })),
          ]}
        />
      )}
      {options.units.length > 1 && (
        <CuteSelect
          value={value.unit}
          onChange={(v) => onChange({ ...value, unit: v })}
          tone="emerald"
          menuTitle="Filter Unit"
          options={[
            { value: '', label: 'Unit: All' },
            ...options.units.map((u) => ({ value: u, label: `Unit ${u}` })),
          ]}
        />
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
