export type PreachingSlotValue = number | boolean | null | undefined;

export interface PreachingCodeOption {
  code: number;
  label: string;
  group: 'preaching' | 'education' | 'worship' | 'admin' | 'temple';
}

export interface PreachingCodeGroup {
  id: PreachingCodeOption['group'];
  title: string;
  headerCls: string;
  badgeCls: string;
  cellCls: string;
  options: PreachingCodeOption[];
}

export const PREACHING_CODE_GROUPS: PreachingCodeGroup[] = [
  {
    id: 'preaching',
    title: 'Preaching',
    headerCls: 'text-sky-900 border-sky-300 bg-sky-50',
    badgeCls: 'bg-sky-600 text-white border-sky-700',
    cellCls: 'bg-sky-600 border-sky-700 text-white',
    options: [
      { code: 101, label: 'Door-to-Door Preaching', group: 'preaching' },
      { code: 102, label: 'Street Preaching', group: 'preaching' },
      { code: 103, label: 'Table Preaching', group: 'preaching' },
      { code: 104, label: 'Event Preaching', group: 'preaching' },
      { code: 105, label: 'Connection Preaching', group: 'preaching' },
      { code: 110, label: 'Family', group: 'preaching' },
      { code: 111, label: 'Worker', group: 'preaching' },
      { code: 112, label: 'Military Service Member', group: 'preaching' },
      { code: 113, label: 'College/University Stu', group: 'preaching' },
      { code: 114, label: 'Mid/High Sch. Stu', group: 'preaching' },
      { code: 115, label: 'Shopping Mall', group: 'preaching' },
      { code: 116, label: 'Institution', group: 'preaching' },
      { code: 117, label: 'Neighbor', group: 'preaching' },
      { code: 118, label: 'Others', group: 'preaching' },
      { code: 120, label: 'Volunteer Activity', group: 'preaching' },
      { code: 121, label: 'PR Activity', group: 'preaching' },
      { code: 122, label: 'Countermeasure', group: 'preaching' },
      { code: 123, label: 'Preaching Support', group: 'preaching' },
      { code: 124, label: 'Preaching Admin', group: 'preaching' },
      { code: 125, label: 'Preaching Materials', group: 'preaching' },
      { code: 126, label: 'Other Preaching Support', group: 'preaching' },
      { code: 127, label: 'Online Mission', group: 'preaching' },
    ],
  },
  {
    id: 'education',
    title: 'Education / Management',
    headerCls: 'text-emerald-900 border-emerald-300 bg-emerald-50',
    badgeCls: 'bg-emerald-600 text-white border-emerald-700',
    cellCls: 'bg-emerald-600 border-emerald-700 text-white',
    options: [
      { code: 201, label: 'Education for New Members', group: 'education' },
      { code: 202, label: 'Education for Non-evangelists', group: 'education' },
      { code: 203, label: 'Education for Evangelists', group: 'education' },
      { code: 204, label: 'Education for Title/Position Holders', group: 'education' },
      { code: 205, label: 'Education for Nurturing the Pastoral Staff', group: 'education' },
      { code: 206, label: 'Education for the Pastoral Staff', group: 'education' },
      { code: 207, label: 'Other Education', group: 'education' },
      { code: 210, label: 'Education Materials', group: 'education' },
      { code: 211, label: 'Education Support', group: 'education' },
      { code: 212, label: 'Member Management', group: 'education' },
      { code: 213, label: 'Other Educational Support', group: 'education' },
    ],
  },
  {
    id: 'worship',
    title: 'Worship / Event',
    headerCls: 'text-violet-900 border-violet-300 bg-violet-50',
    badgeCls: 'bg-violet-600 text-white border-violet-700',
    cellCls: 'bg-violet-600 border-violet-700 text-white',
    options: [
      { code: 301, label: 'Weekly Worship', group: 'worship' },
      { code: 302, label: 'Feast Worship', group: 'worship' },
      { code: 303, label: 'Celebration Worship', group: 'worship' },
      { code: 304, label: 'Worship Materials', group: 'worship' },
      { code: 305, label: 'Other Worship Event', group: 'worship' },
      { code: 306, label: 'Education Event', group: 'worship' },
    ],
  },
  {
    id: 'admin',
    title: 'Administration',
    headerCls: 'text-amber-900 border-amber-300 bg-amber-50',
    badgeCls: 'bg-amber-500 text-white border-amber-600',
    cellCls: 'bg-amber-500 border-amber-600 text-white',
    options: [
      { code: 401, label: 'Personnel Admin', group: 'admin' },
      { code: 402, label: 'Finance Admin', group: 'admin' },
      { code: 403, label: 'Judicial Affairs Admin', group: 'admin' },
      { code: 404, label: 'Secretary Admin', group: 'admin' },
      { code: 405, label: 'Computational Admin', group: 'admin' },
      { code: 406, label: 'Office Admin', group: 'admin' },
      { code: 407, label: 'Asset Management', group: 'admin' },
      { code: 408, label: 'Welfare & Service', group: 'admin' },
      { code: 409, label: 'Other Admin', group: 'admin' },
    ],
  },
  {
    id: 'temple',
    title: 'Temple Construction',
    headerCls: 'text-rose-900 border-rose-300 bg-rose-50',
    badgeCls: 'bg-rose-600 text-white border-rose-700',
    cellCls: 'bg-rose-600 border-rose-700 text-white',
    options: [
      { code: 501, label: 'Temple Construction', group: 'temple' },
      { code: 502, label: 'Facility Management', group: 'temple' },
    ],
  },
];

const CODE_LOOKUP = new Map<number, { option: PreachingCodeOption; group: PreachingCodeGroup }>();
for (const g of PREACHING_CODE_GROUPS) {
  for (const opt of g.options) {
    CODE_LOOKUP.set(opt.code, { option: opt, group: g });
  }
}

export function isPreachingPresent(raw: PreachingSlotValue): boolean {
  if (raw === true) return true;
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0;
}

export function getPreachingNumericCode(raw: PreachingSlotValue): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  return null;
}

export function getPreachingCodeMeta(raw: PreachingSlotValue) {
  const code = getPreachingNumericCode(raw);
  if (code === null) return null;
  const hit = CODE_LOOKUP.get(code);
  if (hit) return { code, ...hit };
  return {
    code,
    option: { code, label: `Code ${code}`, group: 'preaching' as const },
    group: PREACHING_CODE_GROUPS[0],
  };
}
