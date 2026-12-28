export type AttendanceSlotValue = number | boolean | null | undefined;

export interface AttendanceCodeOption {
  code: number;
  label: string;
  group: 'full' | 'partial' | 'other_church' | 'individual';
}

export interface AttendanceCodeGroup {
  id: AttendanceCodeOption['group'];
  title: string;
  subtitle?: string;
  headerCls: string;
  badgeCls: string;
  cellCls: string;
  options: AttendanceCodeOption[];
}

export const ATTENDANCE_CODE_GROUPS: AttendanceCodeGroup[] = [
  {
    id: 'full',
    title: 'Full Attendance',
    headerCls: 'text-emerald-800 border-emerald-300 bg-emerald-50',
    badgeCls: 'bg-emerald-600 text-white border-emerald-700',
    cellCls: 'bg-emerald-600 border-emerald-700 text-white',
    options: [{ code: 1, label: 'Full attendance', group: 'full' }],
  },
  {
    id: 'partial',
    title: 'Partial Attendance (Late)',
    subtitle: 'Put the applicable number according to the reason',
    headerCls: 'text-amber-900 border-amber-300 bg-amber-50',
    badgeCls: 'bg-amber-500 text-white border-amber-600',
    cellCls: 'bg-amber-500 border-amber-600 text-white',
    options: [
      { code: 121, label: 'Work', group: 'partial' },
      { code: 122, label: 'Traffic', group: 'partial' },
      { code: 123, label: 'Persecution or Possibility of Persecution', group: 'partial' },
      { code: 124, label: 'Disease', group: 'partial' },
      { code: 125, label: 'By Force', group: 'partial' },
      { code: 126, label: 'Family Event', group: 'partial' },
      { code: 127, label: 'Others', group: 'partial' },
    ],
  },
  {
    id: 'other_church',
    title: 'Service at Another Church',
    headerCls: 'text-sky-900 border-sky-300 bg-sky-50',
    badgeCls: 'bg-sky-600 text-white border-sky-700',
    cellCls: 'bg-sky-600 border-sky-700 text-white',
    options: [
      { code: 3, label: 'Full Attendance', group: 'other_church' },
      { code: 32, label: 'Partial Attendance (Late)', group: 'other_church' },
    ],
  },
  {
    id: 'individual',
    title: 'General Individual Worship Service',
    headerCls: 'text-violet-900 border-violet-300 bg-violet-50',
    badgeCls: 'bg-violet-600 text-white border-violet-700',
    cellCls: 'bg-violet-600 border-violet-700 text-white',
    options: [
      { code: 211, label: 'Persecution', group: 'individual' },
      { code: 212, label: 'Family Event', group: 'individual' },
      { code: 213, label: 'Domestic Business trip', group: 'individual' },
      {
        code: 214,
        label: 'Overseas (Business Trip, Gospel Preaching, Temporary Stay, etc.)',
        group: 'individual',
      },
      { code: 215, label: 'Natural Disaster / Car Accident', group: 'individual' },
      { code: 216, label: 'Living Far From the Church', group: 'individual' },
      { code: 217, label: 'In Hospital', group: 'individual' },
      { code: 218, label: 'Childbirth', group: 'individual' },
      { code: 219, label: 'Others', group: 'individual' },
    ],
  },
];

const CODE_LOOKUP = new Map<number, { option: AttendanceCodeOption; group: AttendanceCodeGroup }>();
for (const g of ATTENDANCE_CODE_GROUPS) {
  for (const opt of g.options) {
    CODE_LOOKUP.set(opt.code, { option: opt, group: g });
  }
}

/**
 * Normalizes legacy boolean (`true` -> `1`, `false`/null -> `null`) and numeric code values.
 */
export function normalizeAttendanceCode(raw: AttendanceSlotValue): number | null {
  if (raw === true) return 1;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
  return null;
}

/**
 * Returns true when the slot holds any valid attendance code (or legacy `true`).
 */
export function isAttendancePresent(raw: AttendanceSlotValue): boolean {
  return normalizeAttendanceCode(raw) !== null;
}

export function getAttendanceCodeMeta(raw: AttendanceSlotValue) {
  const code = normalizeAttendanceCode(raw);
  if (code === null) return null;
  const hit = CODE_LOOKUP.get(code);
  if (hit) return { code, ...hit };
  return {
    code,
    option: { code, label: `Code ${code}`, group: 'full' as const },
    group: ATTENDANCE_CODE_GROUPS[0],
  };
}
