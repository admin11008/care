import React from 'react';
import type { HierarchyState, Member } from '../types/care';
import { useHierarchyTagsVisible } from '../utils/careEvents';
import { getMemberHierarchyFields } from '../utils/scope';

interface MemberHierarchyBadgesProps {
  member: Member;
  hierarchy: HierarchyState;
  compact?: boolean;
  alwaysShow?: boolean; // Force-show inside MemberProfileModal / detail headers
}

/**
 * Displays Main Zion, Zion, Age, Group, Unit as individual separate chips.
 * Hidden by default in lists/cards so screens stay clean — toggle anytime via
 * the "Tags" button inside the top Scope Filters bar!
 */
export const MemberHierarchyBadges: React.FC<MemberHierarchyBadgesProps> = React.memo(({
  member,
  hierarchy,
  compact = false,
  alwaysShow = false,
}) => {
  const tagsVisible = useHierarchyTagsVisible();
  if (!alwaysShow && !tagsVisible) return null;

  const f = getMemberHierarchyFields(member, hierarchy);
  const items = [
    { label: 'Main Zion', value: f.project, title: f.project, cls: 'bg-pink-50 text-pink-800 border-pink-300' },
    { label: 'Zion', value: f.area, title: f.area, cls: 'bg-violet-50 text-violet-800 border-violet-300' },
    { label: 'Age', value: f.age, title: f.ageFull, cls: 'bg-sky-50 text-sky-800 border-sky-300' },
    {
      label: 'Group',
      value: f.group,
      title: f.groupFull !== f.group ? `${f.groupFull} (${f.group})` : f.groupFull,
      cls: 'bg-amber-50 text-amber-900 border-amber-400',
    },
    {
      label: 'Unit',
      value: f.unit,
      title: f.unitFull !== f.unit ? `${f.unitFull} (${f.unit})` : f.unitFull,
      cls: 'bg-emerald-50 text-emerald-800 border-emerald-400',
    },
  ].filter((x) => x.value !== '—');

  if (items.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1 mt-1">
      {items.map((item) => (
        <span
          key={item.label}
          className={`inline-flex items-center gap-1 rounded-md border font-extrabold ${item.cls} ${
            compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[10px]'
          }`}
          title={`${item.label}: ${item.title}`}
        >
          {item.value}
        </span>
      ))}
    </div>
  );
});
