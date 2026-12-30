import type { CareUser, InputWindowMode, InputWindowRule } from '../types/care';
import { formatMonthTitle, getDaysInMonth, type WeekSchedule } from './calendar';

export const DEFAULT_INPUT_WINDOW_RULE: InputWindowRule = { mode: 'this_week' };

export const INPUT_WINDOW_OPTIONS: {
  value: InputWindowMode;
  label: string;
  shortLabel: string;
  desc: string;
}[] = [
  {
    value: 'full_past',
    label: 'Full Past',
    shortLabel: 'Full Past',
    desc: 'All past dates up to Today (future blocked)',
  },
  {
    value: 'selected_dates',
    label: 'Selected Dates',
    shortLabel: 'Selected Dates',
    desc: 'Only between chosen Start & End date (future blocked)',
  },
  {
    value: 'selected_month',
    label: 'Selected Month',
    shortLabel: 'Selected Month',
    desc: 'Only one chosen month (future blocked)',
  },
  {
    value: 'only_this_month',
    label: 'Only This Month',
    shortLabel: 'This Month',
    desc: 'Current calendar month up to Today',
  },
  {
    value: 'last_and_this_week',
    label: 'Last Week and This Week',
    shortLabel: 'Last & This Wk',
    desc: 'Previous Sun–Sat week + current week up to Today',
  },
  {
    value: 'this_week',
    label: 'This Week',
    shortLabel: 'This Week',
    desc: 'Current Sun–Sat week up to Today (Default)',
  },
  {
    value: 'today',
    label: 'Today',
    shortLabel: 'Today',
    desc: 'Only Today’s date allowed',
  },
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function dateToIsoLocal(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getTodayIsoLocal(): string {
  return dateToIsoLocal(new Date());
}

export function getCurrentMonthKeyLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

/**
 * Returns Sunday–Saturday bounds for the week containing `refDate` (matches Care calendar weeks).
 */
export function getWeekBoundsIso(refDate = new Date()): { start: string; end: string } {
  const start = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  start.setDate(start.getDate() - start.getDay()); // Sunday
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  end.setDate(end.getDate() + 6); // Saturday
  return { start: dateToIsoLocal(start), end: dateToIsoLocal(end) };
}

export function getLastAndThisWeekStartIso(refDate = new Date()): string {
  const start = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  start.setDate(start.getDate() - start.getDay() - 7); // Previous Sunday
  return dateToIsoLocal(start);
}

export function resolveEffectiveInputRule(
  user: CareUser | null,
  globalRule?: InputWindowRule | null
): InputWindowRule {
  if (user?.inputRule?.mode) return user.inputRule;
  if (globalRule?.mode) return globalRule;
  return DEFAULT_INPUT_WINDOW_RULE;
}

export function formatInputRuleLabel(rule?: InputWindowRule | null): string {
  const r = rule?.mode ? rule : DEFAULT_INPUT_WINDOW_RULE;
  if (r.mode === 'selected_dates') {
    if (r.startDate && r.endDate) return `${r.startDate} → ${r.endDate}`;
    if (r.startDate) return `From ${r.startDate}`;
    if (r.endDate) return `Until ${r.endDate}`;
    return 'Selected Dates';
  }
  if (r.mode === 'selected_month' && r.monthKey) {
    return formatMonthTitle(r.monthKey);
  }
  return INPUT_WINDOW_OPTIONS.find((o) => o.value === r.mode)?.label || 'This Week';
}

export interface DateEditStatus {
  allowed: boolean;
  reason: string;
}

/**
 * Checks whether a single calendar date (`YYYY-MM-DD`) can be edited by `user`.
 * - Admins: ALWAYS allowed (past, present, future).
 * - Leaders:
 *   1. Tomorrow & ALL future dates (`dateStr > today`) are ALWAYS blocked!
 *   2. Must fall inside the leader's effective `InputWindowRule`.
 */
export function getDateEditStatus(
  dateStr: string,
  user: CareUser | null,
  globalRule?: InputWindowRule | null
): DateEditStatus {
  if (!user) return { allowed: false, reason: 'Sign in required' };
  if (user.role === 'admin') return { allowed: true, reason: '' };
  if (user.role !== 'leader' || user.status === 'inactive') {
    return { allowed: false, reason: 'Not authorized' };
  }

  const now = new Date();
  const today = dateToIsoLocal(now);

  // HARD GLOBAL RULE: Tomorrow & future dates blocked for ALL leaders
  if (dateStr > today) {
    return { allowed: false, reason: 'Tomorrow & future dates are locked for Leaders' };
  }

  const rule = resolveEffectiveInputRule(user, globalRule);

  switch (rule.mode) {
    case 'full_past':
      return { allowed: true, reason: '' };

    case 'today':
      return dateStr === today
        ? { allowed: true, reason: '' }
        : { allowed: false, reason: 'Allowed input: Today only' };

    case 'this_week': {
      const { start } = getWeekBoundsIso(now);
      return dateStr >= start
        ? { allowed: true, reason: '' }
        : { allowed: false, reason: 'Allowed input: This Week only' };
    }

    case 'last_and_this_week': {
      const start = getLastAndThisWeekStartIso(now);
      return dateStr >= start
        ? { allowed: true, reason: '' }
        : { allowed: false, reason: 'Allowed input: Last Week & This Week only' };
    }

    case 'only_this_month': {
      const curMonth = getCurrentMonthKeyLocal();
      return dateStr.startsWith(`${curMonth}-`)
        ? { allowed: true, reason: '' }
        : { allowed: false, reason: `Allowed input: ${formatMonthTitle(curMonth)} only` };
    }

    case 'selected_month': {
      const target = rule.monthKey || getCurrentMonthKeyLocal();
      return dateStr.startsWith(`${target}-`)
        ? { allowed: true, reason: '' }
        : { allowed: false, reason: `Allowed input: ${formatMonthTitle(target)} only` };
    }

    case 'selected_dates': {
      const start = rule.startDate || '';
      const end = rule.endDate || today;
      if (start && dateStr < start) {
        return { allowed: false, reason: `Allowed input starts ${start}` };
      }
      if (end && dateStr > end) {
        return { allowed: false, reason: `Allowed input ends ${end}` };
      }
      return { allowed: true, reason: '' };
    }

    default: {
      const { start } = getWeekBoundsIso(now);
      return dateStr >= start
        ? { allowed: true, reason: '' }
        : { allowed: false, reason: 'Allowed input: This Week only' };
    }
  }
}

export function isDateEditable(
  dateStr: string,
  user: CareUser | null,
  globalRule?: InputWindowRule | null
): boolean {
  return getDateEditStatus(dateStr, user, globalRule).allowed;
}

/**
 * Checks whether a church service week (`WeekSchedule` inside `monthKey`) is editable
 * for weekly inputs like **Tithe** and **Visit**.
 * A week is editable if at least ONE date in that week (from its Tuesday/Saturday/range,
 * and <= today) passes `getDateEditStatus`.
 */
export function getWeekEditStatus(
  week: WeekSchedule,
  monthKey: string,
  user: CareUser | null,
  globalRule?: InputWindowRule | null
): DateEditStatus {
  if (!user) return { allowed: false, reason: 'Sign in required' };
  if (user.role === 'admin') return { allowed: true, reason: '' };
  if (user.role !== 'leader' || user.status === 'inactive') {
    return { allowed: false, reason: 'Not authorized' };
  }

  // Derive the full Sun–Sat dates belonging to this week within `monthKey`
  const anchorIso = week.tuesdayDate || week.saturdayDate;
  if (!anchorIso) return { allowed: false, reason: 'Invalid week' };

  const [y, m, d] = anchorIso.split('-').map(Number);
  const anchorDate = new Date(y, (m || 1) - 1, d || 1);
  const sunday = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate());
  sunday.setDate(sunday.getDate() - sunday.getDay());

  const maxDay = getDaysInMonth(monthKey);
  const monthPrefix = `${monthKey}-`;

  let hasAnyNonFutureDay = false;
  const today = getTodayIsoLocal();
  let lastReason = 'Locked';

  for (let i = 0; i < 7; i++) {
    const cur = new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + i);
    const iso = dateToIsoLocal(cur);
    if (!iso.startsWith(monthPrefix)) continue;
    const dayNum = cur.getDate();
    if (dayNum < 1 || dayNum > maxDay) continue;
    if (iso <= today) hasAnyNonFutureDay = true;
    const st = getDateEditStatus(iso, user, globalRule);
    if (st.allowed) return { allowed: true, reason: '' };
    lastReason = st.reason;
  }

  if (!hasAnyNonFutureDay) {
    return { allowed: false, reason: 'Future week is locked for Leaders' };
  }
  return { allowed: false, reason: lastReason };
}
