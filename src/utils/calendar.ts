import type { MemberMonthRecord } from '../types/care';
import { getAttendanceCodeMeta, isAttendancePresent } from './attendanceCodes';
import { getPreachingCodeMeta, isPreachingPresent } from './preachingCodes';

export interface WeekSchedule {
  weekNumber: number; // 1..5
  weekKey: string; // W1..W5
  label: string; // "1st Week", "2nd Week", ...
  shortLabel: string; // "W1", "W2", ...
  tuesdayDate: string | null; // YYYY-MM-DD
  tuesdayDisplay: string; // e.g. "Dec 1"
  saturdayDate: string | null; // YYYY-MM-DD
  saturdayDisplay: string; // e.g. "Dec 5"
  rangeLabel: string; // e.g. "Dec 1 - Dec 7"
}

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function formatMonthKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function parseMonthKey(monthKey: string): { year: number; monthIndex: number } {
  const [yStr, mStr] = monthKey.split('-');
  return {
    year: Number(yStr) || new Date().getFullYear(),
    monthIndex: (Number(mStr) || 1) - 1,
  };
}

export function formatMonthTitle(monthKey: string): string {
  const { year, monthIndex } = parseMonthKey(monthKey);
  return `${FULL_MONTHS[monthIndex]} ${year}`;
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const { year, monthIndex } = parseMonthKey(monthKey);
  const d = new Date(year, monthIndex + delta, 1);
  return formatMonthKey(d);
}

export function getDaysInMonth(monthKey: string): number {
  const { year, monthIndex } = parseMonthKey(monthKey);
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function formatIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Generates up to 5 weeks for a given YYYY-MM month.
 * Each week pairs its Tuesday (T) and Saturday (S1, S2, S3) in calendar order.
 * Weeks run Sunday -> Saturday (standard church week), so Tuesday & Saturday in the same
 * calendar week belong together. If a month starts on Wed-Sat, that partial week has Saturday;
 * if a month ends on Tue-Fri, that final week has Tuesday.
 */
export function getMonthWeeks(monthKey: string): WeekSchedule[] {
  const { year, monthIndex } = parseMonthKey(monthKey);
  const totalDays = getDaysInMonth(monthKey);
  const shortMonth = SHORT_MONTHS[monthIndex];

  // Group days of the month into Sunday-to-Saturday calendar weeks
  const rawWeeks: { days: number[]; tue: number | null; sat: number | null }[] = [];
  let current: { days: number[]; tue: number | null; sat: number | null } | null = null;

  for (let day = 1; day <= totalDays; day++) {
    const dow = new Date(year, monthIndex, day).getDay(); // 0=Sun, 2=Tue, 6=Sat
    if (!current || dow === 0) {
      current = { days: [], tue: null, sat: null };
      rawWeeks.push(current);
    }
    current.days.push(day);
    if (dow === 2) current.tue = day;
    if (dow === 6) current.sat = day;
  }

  // Keep only weeks that contain at least a Tuesday or a Saturday (typically 4 or 5 weeks)
  const serviceWeeks = rawWeeks.filter((w) => w.tue !== null || w.sat !== null);

  return serviceWeeks.map((w, idx) => {
    const weekNumber = idx + 1;
    const firstDay = w.days[0];
    const lastDay = w.days[w.days.length - 1];
    return {
      weekNumber,
      weekKey: `W${weekNumber}`,
      label: `${ORDINALS[idx] ?? `${weekNumber}th`} Week`,
      shortLabel: `W${weekNumber}`,
      tuesdayDate: w.tue ? formatIsoDate(year, monthIndex, w.tue) : null,
      tuesdayDisplay: w.tue ? `${w.tue} ${shortMonth}` : '—',
      saturdayDate: w.sat ? formatIsoDate(year, monthIndex, w.sat) : null,
      saturdayDisplay: w.sat ? `${w.sat} ${shortMonth}` : '—',
      rangeLabel: `${shortMonth} ${firstDay}–${lastDay}`,
    };
  });
}

export interface MemberMonthlyStats {
  attendanceTotal: number;
  weeklyAttendanceCounts: number[]; // per week index
  is1W: boolean; // >= 1 attendance
  is4W: boolean; // >= 4 attendances
  attendanceByGroup: {
    full: number;
    partial: number;
    other_church: number;
    individual: number;
  };
  attendanceByCode: Record<number, number>;
  titheWeeksPaid: number;
  tithePaidAny: boolean;
  preachingMorning: number;
  preachingAfternoon: number;
  preachingEvening: number;
  preachingTotalSessions: number;
  preachingTotalDays: number;
  preachingByGroup: {
    preaching: number;
    education: number;
    worship: number;
    admin: number;
    temple: number;
    legacy: number;
  };
  preachingByCode: Record<number, number>;
  visitsCount: number; // weeks with any visitor/subject/unityVisit
  unityVisitsCount: number;
  visitedAny: boolean;
}

export function computeMemberStats(
  record: MemberMonthRecord | undefined,
  weeks: WeekSchedule[],
  daysInMonth: number
): MemberMonthlyStats {
  const attendance = record?.attendance ?? {};
  const tithe = record?.tithe ?? {};
  const preaching = record?.preaching ?? {};
  const visits = record?.visits ?? {};

  let attendanceTotal = 0;
  const attendanceByGroup = { full: 0, partial: 0, other_church: 0, individual: 0 };
  const attendanceByCode: Record<number, number> = {};

  const recordAtt = (raw: unknown) => {
    const meta = getAttendanceCodeMeta(raw as number | boolean | null | undefined);
    if (!meta) return 0;
    attendanceByGroup[meta.group.id] += 1;
    attendanceByCode[meta.code] = (attendanceByCode[meta.code] || 0) + 1;
    return 1;
  };

  const weeklyAttendanceCounts = weeks.map((w) => {
    let wCount = 0;
    if (w.tuesdayDate && isAttendancePresent(attendance[w.tuesdayDate]?.T)) {
      wCount += recordAtt(attendance[w.tuesdayDate]?.T);
    }
    if (w.saturdayDate) {
      const sat = attendance[w.saturdayDate];
      if (isAttendancePresent(sat?.S1)) wCount += recordAtt(sat?.S1);
      if (isAttendancePresent(sat?.S2)) wCount += recordAtt(sat?.S2);
      if (isAttendancePresent(sat?.S3)) wCount += recordAtt(sat?.S3);
    }
    attendanceTotal += wCount;
    return wCount;
  });

  let titheWeeksPaid = 0;
  weeks.forEach((w) => {
    if (tithe[w.weekKey]) titheWeeksPaid += 1;
  });

  let preachingMorning = 0;
  let preachingAfternoon = 0;
  let preachingEvening = 0;
  let preachingTotalDays = 0;
  const preachingByGroup = {
    preaching: 0,
    education: 0,
    worship: 0,
    admin: 0,
    temple: 0,
    legacy: 0,
  };
  const preachingByCode: Record<number, number> = {};

  const recordPreach = (raw: unknown) => {
    const meta = getPreachingCodeMeta(raw as number | boolean | null | undefined);
    if (meta) {
      preachingByGroup[meta.group.id] += 1;
      preachingByCode[meta.code] = (preachingByCode[meta.code] || 0) + 1;
    } else if (raw === true) {
      preachingByGroup.legacy += 1;
    }
  };

  for (let d = 1; d <= daysInMonth; d++) {
    const entry = preaching[String(d)];
    if (!entry) continue;
    let dayHit = false;
    if (isPreachingPresent(entry.M)) {
      preachingMorning += 1;
      recordPreach(entry.M);
      dayHit = true;
    }
    if (isPreachingPresent(entry.A)) {
      preachingAfternoon += 1;
      recordPreach(entry.A);
      dayHit = true;
    }
    if (isPreachingPresent(entry.E)) {
      preachingEvening += 1;
      recordPreach(entry.E);
      dayHit = true;
    }
    if (dayHit) preachingTotalDays += 1;
  }

  let visitsCount = 0;
  let unityVisitsCount = 0;
  weeks.forEach((w) => {
    const v = visits[w.weekKey];
    if (!v) return;
    const hasVisit =
      Boolean(v.visitor1?.trim()) ||
      Boolean(v.visitor2?.trim()) ||
      Boolean(v.visitor3?.trim()) ||
      Boolean(v.subject?.trim()) ||
      Boolean(v.unityVisit);
    if (hasVisit) visitsCount += 1;
    if (v.unityVisit) unityVisitsCount += 1;
  });

  return {
    attendanceTotal,
    weeklyAttendanceCounts,
    is1W: attendanceTotal >= 1,
    is4W: attendanceTotal >= 4,
    attendanceByGroup,
    attendanceByCode,
    titheWeeksPaid,
    tithePaidAny: titheWeeksPaid > 0,
    preachingMorning,
    preachingAfternoon,
    preachingEvening,
    preachingTotalSessions: preachingMorning + preachingAfternoon + preachingEvening,
    preachingTotalDays,
    preachingByGroup,
    preachingByCode,
    visitsCount,
    unityVisitsCount,
    visitedAny: visitsCount > 0,
  };
}
