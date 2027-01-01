import type {
  CategoryTargetKey,
  MemberMonthRecord,
  TargetPeriod,
} from '../types/care';
import { isAttendancePresent } from './attendanceCodes';
import {
  formatIsoDate,
  getDaysInMonth,
  getMonthWeeks,
  parseMonthKey,
  type WeekSchedule,
} from './calendar';
import { isPreachingPresent } from './preachingCodes';

export interface TargetPeriodSpec {
  period?: TargetPeriod;
  weekKey?: string;
  startDate?: string;
  endDate?: string;
}

export interface TargetProgressResult {
  achieved: number;
  goal: number;
  pct: number;
  reached: boolean;
  periodLabel: string;
  periodType: TargetPeriod;
}

function clampPct(achieved: number, goal: number): number {
  if (!goal || goal <= 0) return 0;
  return Math.min(100, Math.round((achieved / goal) * 100));
}

function getWeekDayNumbers(week: WeekSchedule, maxDay: number): number[] {
  const m = week.rangeLabel.match(/(\d+)[–-](\d+)/);
  if (!m) return [];
  const start = Math.max(1, Number(m[1]));
  const end = Math.min(maxDay, Number(m[2]));
  const days: number[] = [];
  for (let d = start; d <= end; d++) days.push(d);
  return days;
}

function weekOverlapsRange(
  week: WeekSchedule,
  monthKey: string,
  maxDay: number,
  startDate: string,
  endDate: string
): boolean {
  const { year, monthIndex } = parseMonthKey(monthKey);
  const days = getWeekDayNumbers(week, maxDay);
  return days.some((d) => {
    const iso = formatIsoDate(year, monthIndex, d);
    return iso >= startDate && iso <= endDate;
  });
}

function shortDateLabel(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—';
  const [, m, d] = iso.split('-');
  return `${Number(d)}/${Number(m)}`;
}

export function formatTargetPeriodLabel(spec: TargetPeriodSpec, monthKey: string): string {
  const p: TargetPeriod = spec.period || 'monthly';
  if (p === 'weekly') {
    const wk = getMonthWeeks(monthKey).find((w) => w.weekKey === spec.weekKey);
    return wk ? `${wk.shortLabel} (${wk.rangeLabel})` : spec.weekKey || 'Weekly';
  }
  if (p === 'selected_days') {
    if (spec.startDate && spec.endDate) {
      return spec.startDate === spec.endDate
        ? shortDateLabel(spec.startDate)
        : `${shortDateLabel(spec.startDate)}–${shortDateLabel(spec.endDate)}`;
    }
    if (spec.startDate) return `From ${shortDateLabel(spec.startDate)}`;
    return 'Selected Days';
  }
  return 'Monthly';
}

export function computeAttendanceTargetProgress(
  record: MemberMonthRecord | undefined,
  monthKey: string,
  monthlyTotal: number,
  goal: number,
  spec: TargetPeriodSpec
): TargetProgressResult {
  const periodType: TargetPeriod = spec.period || 'monthly';
  const attendance = record?.attendance || {};
  const weeks = getMonthWeeks(monthKey);
  const safeGoal = Math.max(1, goal || 4);

  let achieved = monthlyTotal;

  if (periodType === 'weekly') {
    const wk = weeks.find((w) => w.weekKey === spec.weekKey) || weeks[0];
    let count = 0;
    if (wk) {
      if (wk.tuesdayDate && isAttendancePresent(attendance[wk.tuesdayDate]?.T)) count += 1;
      if (wk.saturdayDate) {
        const sat = attendance[wk.saturdayDate];
        if (isAttendancePresent(sat?.S1)) count += 1;
        if (isAttendancePresent(sat?.S2)) count += 1;
        if (isAttendancePresent(sat?.S3)) count += 1;
      }
    }
    achieved = count;
  } else if (periodType === 'selected_days' && spec.startDate) {
    const start = spec.startDate;
    const end = spec.endDate && spec.endDate >= start ? spec.endDate : start;
    let count = 0;
    Object.entries(attendance).forEach(([dateStr, entry]) => {
      if (dateStr < start || dateStr > end || !entry) return;
      if (isAttendancePresent(entry.T)) count += 1;
      if (isAttendancePresent(entry.S1)) count += 1;
      if (isAttendancePresent(entry.S2)) count += 1;
      if (isAttendancePresent(entry.S3)) count += 1;
    });
    achieved = count;
  }

  return {
    achieved,
    goal: safeGoal,
    pct: clampPct(achieved, safeGoal),
    reached: achieved >= safeGoal,
    periodLabel: formatTargetPeriodLabel(spec, monthKey),
    periodType,
  };
}

export function computeCategoryTargetProgress(
  category: CategoryTargetKey,
  record: MemberMonthRecord | undefined,
  monthKey: string,
  monthlyValue: number,
  goal: number,
  spec: TargetPeriodSpec
): TargetProgressResult {
  const periodType: TargetPeriod = spec.period || 'monthly';
  const safeGoal = Math.max(1, goal || 1);

  if (category === 'elohim' || category === 'preaching_academy' || category === 'study') {
    return {
      achieved: monthlyValue,
      goal: safeGoal,
      pct: clampPct(monthlyValue, safeGoal),
      reached: monthlyValue >= safeGoal,
      periodLabel: formatTargetPeriodLabel(spec, monthKey),
      periodType,
    };
  }

  const weeks = getMonthWeeks(monthKey);
  const maxDay = getDaysInMonth(monthKey);
  const { year, monthIndex } = parseMonthKey(monthKey);
  let achieved = monthlyValue;

  if (periodType === 'weekly') {
    const wk = weeks.find((w) => w.weekKey === spec.weekKey) || weeks[0];
    if (!wk) {
      achieved = 0;
    } else if (category === 'sabbath_school') {
      achieved = record?.sabbathSchool?.[wk.weekKey] ? 1 : 0;
    } else if (category === 'tithe') {
      achieved = record?.tithe?.[wk.weekKey] ? 1 : 0;
    } else if (category === 'visit') {
      const v = record?.visits?.[wk.weekKey];
      achieved =
        v &&
        (v.visitor1?.trim() ||
          v.visitor2?.trim() ||
          v.visitor3?.trim() ||
          v.subject?.trim() ||
          v.unityVisit)
          ? 1
          : 0;
    } else if (category === 'preaching') {
      const days = getWeekDayNumbers(wk, maxDay);
      achieved = days.reduce((sum, d) => {
        const entry = record?.preaching?.[String(d)];
        return (
          sum +
          (entry &&
          (isPreachingPresent(entry.M) ||
            isPreachingPresent(entry.A) ||
            isPreachingPresent(entry.E))
            ? 1
            : 0)
        );
      }, 0);
    }
  } else if (periodType === 'selected_days' && spec.startDate) {
    const start = spec.startDate;
    const end = spec.endDate && spec.endDate >= start ? spec.endDate : start;
    if (category === 'sabbath_school') {
      achieved = weeks.reduce((sum, wk) => {
        if (!wk.saturdayDate || wk.saturdayDate < start || wk.saturdayDate > end) return sum;
        return sum + (record?.sabbathSchool?.[wk.weekKey] ? 1 : 0);
      }, 0);
    } else if (category === 'tithe') {
      achieved = weeks.reduce((sum, wk) => {
        if (!weekOverlapsRange(wk, monthKey, maxDay, start, end)) return sum;
        return sum + (record?.tithe?.[wk.weekKey] ? 1 : 0);
      }, 0);
    } else if (category === 'visit') {
      achieved = weeks.reduce((sum, wk) => {
        if (!weekOverlapsRange(wk, monthKey, maxDay, start, end)) return sum;
        const v = record?.visits?.[wk.weekKey];
        const hasVisit = Boolean(
          v &&
            (v.visitor1?.trim() ||
              v.visitor2?.trim() ||
              v.visitor3?.trim() ||
              v.subject?.trim() ||
              v.unityVisit)
        );
        return sum + (hasVisit ? 1 : 0);
      }, 0);
    } else if (category === 'preaching') {
      let count = 0;
      for (let d = 1; d <= maxDay; d++) {
        const iso = formatIsoDate(year, monthIndex, d);
        if (iso < start || iso > end) continue;
        const entry = record?.preaching?.[String(d)];
        if (
          entry &&
          (isPreachingPresent(entry.M) ||
            isPreachingPresent(entry.A) ||
            isPreachingPresent(entry.E))
        ) {
          count += 1;
        }
      }
      achieved = count;
    }
  }

  return {
    achieved,
    goal: safeGoal,
    pct: clampPct(achieved, safeGoal),
    reached: achieved >= safeGoal,
    periodLabel: formatTargetPeriodLabel(spec, monthKey),
    periodType,
  };
}
