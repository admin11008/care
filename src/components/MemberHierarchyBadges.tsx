import React from 'react';
import type { HierarchyState, Member } from '../types/care';
import { getMemberHierarchyFields } from '../utils/scope';

interface MemberHierarchyBadgesProps {
  member: Member;
  hierarchy: HierarchyState;
  compact?: boolean;
}

/**
 * Displays Project, Area, Age, Group, Unit as individual separate chips
 * instead of a single concatenated `Nellore > Muthukur > ...` string.
 */
export const MemberHierarchyBadges: React.FC<MemberHierarchyBadgesProps> = ({
  member,
  hierarchy,
  compact = false,
}) => {
  const f = getMemberHierarchyFields(member, hierarchy);
  const items = [
    { label: 'Main Zion', value: f.project, cls: 'bg-pink-50 text-pink-700 border-pink-100' },
    { label: 'Zion', value: f.area, cls: 'bg-violet-50 text-violet-700 border-violet-100' },
    { label: 'Age', value: f.age, cls: 'bg-sky-50 text-sky-700 border-sky-100' },
    { label: 'Group', value: f.group, cls: 'bg-amber-50 text-amber-700 border-amber-100' },
    { label: 'Unit', value: f.unit, cls: 'bg-emerald-50 text-emerald-700 border-emerald-100' },
  ].filter((x) => x.value !== '—');

  if (items.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1 mt-1">
      {items.map((item) => (
        <span
          key={item.label}
          className={`inline-flex items-center gap-1 rounded-md border font-bold ${item.cls} ${
            compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-0.5 text-[10px]'
          }`}
          title={item.label}
        >
          {item.value}
        </span>
      ))}
    </div>
  );
};
