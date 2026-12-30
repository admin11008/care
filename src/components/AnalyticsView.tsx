import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import type { InputSubTab, Member, MemberAcademyRecord, MemberMonthRecord } from '../types/care';
import { computeMemberStats, getDaysInMonth, getMonthWeeks, shiftMonthKey } from '../utils/calendar';
import { fastCacheSync } from '../utils/fastCache';
import {
  ELOHIM_SECTIONS,
  PREACHING_ACADEMY_SECTIONS,
  ACADEMY_SLOT_KEYS,
  type AcademySectionDef,
} from '../utils/academies';
import { getMemberHierarchyFields } from '../utils/scope';
import { stripPrefixNum } from '../utils/ordering';
import {
  ATTENDANCE_REASON_GROUPS,
  NON_ATTENDANCE_REASON_GROUPS,
  getReasonCodeMeta,
} from '../utils/memberMeta';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { CuteSelect } from './CuteSelect';
import { StickyTableScroll } from './StickyTableScroll';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookMarked,
  BookOpen,
  CalendarCheck2,
  Coins,
  GraduationCap,
  Home,
  Megaphone,
  TrendingUp,
} from 'lucide-react';

interface AnalyticsViewProps {
  scope: ScopeSelection;
  category: InputSubTab;
  onCategoryChange: (next: InputSubTab) => void;
}

type CompareMode = 'prev' | '3m' | '6m' | 'year' | 'custom';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pct(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((part / total) * 100);
}

function monthShortLabel(key: string): string {
  const [y, m] = key.split('-');
  const mi = (Number(m) || 1) - 1;
  return `${MONTHS_SHORT[mi] || m} '${(y || '').slice(-2)}`;
}

function countSSTicks(rec: MemberMonthRecord | undefined, monthKey: string): number {
  if (!rec?.sabbathSchool) return 0;
  const weeks = getMonthWeeks(monthKey).filter((w) => Boolean(w.saturdayDate));
  let c = 0;
  for (const w of weeks) if (rec.sabbathSchool[w.weekKey]) c += 1;
  return c;
}

interface SnapshotMetrics {
  members: number;
  // Attendance
  att1W: number;
  att4W: number;
  att0W: number;
  attSessions: number;
  attFull: number;
  attPartial: number;
  attOther: number;
  attIndividual: number;
  // Sabbath School
  ss0: number;
  ss1: number;
  ss2: number;
  ss3: number;
  ss4p: number;
  ssTotalTicks: number;
  // Tithe
  tithers: number;
  nonTithers: number;
  tithePaidWeeks: number;
  // Preaching
  p0: number;
  p1_4: number;
  p5_8: number;
  p9_12: number;
  p12p: number;
  pActive: number;
  pSessions: number;
  pDays: number;
  pM: number;
  pA: number;
  pE: number;
  pGrpPreaching: number;
  pGrpEducation: number;
  pGrpWorship: number;
  pGrpAdmin: number;
  pGrpTemple: number;
  // Visit
  vVisited: number;
  v0: number;
  vTotal: number;
  vUnity: number;
}

function computeSnapshot(
  members: Member[],
  recMap: Record<string, MemberMonthRecord>,
  monthKey: string
): SnapshotMetrics {
  const weeks = getMonthWeeks(monthKey);
  const days = getDaysInMonth(monthKey);
  const s: SnapshotMetrics = {
    members: members.length,
    att1W: 0, att4W: 0, att0W: 0, attSessions: 0,
    attFull: 0, attPartial: 0, attOther: 0, attIndividual: 0,
    ss0: 0, ss1: 0, ss2: 0, ss3: 0, ss4p: 0, ssTotalTicks: 0,
    tithers: 0, nonTithers: 0, tithePaidWeeks: 0,
    p0: 0, p1_4: 0, p5_8: 0, p9_12: 0, p12p: 0, pActive: 0,
    pSessions: 0, pDays: 0, pM: 0, pA: 0, pE: 0,
    pGrpPreaching: 0, pGrpEducation: 0, pGrpWorship: 0, pGrpAdmin: 0, pGrpTemple: 0,
    vVisited: 0, v0: 0, vTotal: 0, vUnity: 0,
  };

  for (const m of members) {
    const rec = recMap[m.id];
    const st = computeMemberStats(rec, weeks, days);

    // Attendance
    if (st.attendanceTotal === 0) s.att0W += 1;
    if (st.is1W) s.att1W += 1;
    if (st.is4W) s.att4W += 1;
    s.attSessions += st.attendanceTotal;
    s.attFull += st.attendanceByGroup.full;
    s.attPartial += st.attendanceByGroup.partial;
    s.attOther += st.attendanceByGroup.other_church;
    s.attIndividual += st.attendanceByGroup.individual;

    // Sabbath School
    const ss = countSSTicks(rec, monthKey);
    s.ssTotalTicks += ss;
    if (ss === 0) s.ss0 += 1;
    else if (ss === 1) s.ss1 += 1;
    else if (ss === 2) s.ss2 += 1;
    else if (ss === 3) s.ss3 += 1;
    else s.ss4p += 1;

    // Tithe
    if (st.tithePaidAny) s.tithers += 1;
    else s.nonTithers += 1;
    s.tithePaidWeeks += st.titheWeeksPaid;

    // Preaching
    const pd = st.preachingTotalDays;
    if (pd === 0) s.p0 += 1;
    else {
      s.pActive += 1;
      if (pd <= 4) s.p1_4 += 1;
      else if (pd <= 8) s.p5_8 += 1;
      else if (pd <= 12) s.p9_12 += 1;
      else s.p12p += 1;
    }
    s.pSessions += st.preachingTotalSessions;
    s.pDays += pd;
    s.pM += st.preachingMorning;
    s.pA += st.preachingAfternoon;
    s.pE += st.preachingEvening;
    s.pGrpPreaching += st.preachingByGroup.preaching;
    s.pGrpEducation += st.preachingByGroup.education;
    s.pGrpWorship += st.preachingByGroup.worship;
    s.pGrpAdmin += st.preachingByGroup.admin;
    s.pGrpTemple += st.preachingByGroup.temple;

    // Visit
    if (st.visitedAny) s.vVisited += 1;
    else s.v0 += 1;
    s.vTotal += st.visitsCount;
    s.vUnity += st.unityVisitsCount;
  }

  return s;
}

const DeltaBadge: React.FC<{ current: number; compare: number; invert?: boolean; suffix?: string }> = ({
  current,
  compare,
  invert = false,
  suffix = '',
}) => {
  const diff = current - compare;
  if (diff === 0) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-extrabold care-delta-neutral tabular-nums">
        0{suffix}
      </span>
    );
  }
  const good = invert ? diff < 0 : diff > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
        good ? 'care-delta-good' : 'care-delta-bad'
      }`}
    >
      {diff > 0 ? <ArrowUp className="w-2.5 h-2.5" /> : <ArrowDown className="w-2.5 h-2.5" />}
      {Math.abs(diff)}
      {suffix}
    </span>
  );
};

const ProgressBarRow: React.FC<{
  label: string;
  sublabel?: string;
  value: number;
  total: number;
  barCls?: string;
  rightExtra?: React.ReactNode;
}> = ({ label, sublabel, value, total, barCls = 'bg-violet-600', rightExtra }) => {
  const p = pct(value, total);
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="min-w-0">
          <span className="font-extrabold text-indigo-950 truncate block">{label}</span>
          {sublabel && <span className="text-[10px] font-bold text-slate-500">{sublabel}</span>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {rightExtra}
          <span className="font-black text-slate-800 tabular-nums">{value}</span>
          <span className="min-w-[38px] text-right text-[11px] font-extrabold text-violet-700 tabular-nums">
            {p}%
          </span>
        </div>
      </div>
      <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barCls}`}
          style={{ width: `${Math.min(100, Math.max(0, p))}%` }}
        />
      </div>
    </div>
  );
};

const TrendBarChart: React.FC<{
  points: { label: string; value: number; pctVal?: number }[];
  color: string;
  unit?: string;
}> = ({ points, color, unit = '' }) => {
  const maxVal = Math.max(1, ...points.map((p) => p.value));
  return (
    <div className="w-full overflow-x-auto pb-1">
      <div className="flex items-end gap-2 min-w-max h-40 px-2 pt-5">
        {points.map((pt, i) => {
          const hPct = Math.round((pt.value / maxVal) * 100);
          return (
            <div key={`${pt.label}-${i}`} className="flex flex-col items-center gap-1 min-w-[46px]">
              <span className="text-[10px] font-black text-indigo-950 tabular-nums">
                {pt.value}
                {unit}
              </span>
              <div className="w-7 h-24 rounded-t-xl bg-slate-100 flex items-end overflow-hidden border border-purple-200/70">
                <div
                  className="w-full rounded-t-lg transition-all duration-300"
                  style={{ height: `${Math.max(pt.value > 0 ? 6 : 0, hPct)}%`, backgroundColor: color }}
                />
              </div>
              <span className="text-[10px] font-bold text-slate-600 whitespace-nowrap">
                {pt.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  scope,
  category,
  onCategoryChange,
}) => {
  const {
    careUser,
    monthKey: globalMonthKey,
    scopedHierarchy,
    fullHierarchy,
    recordsByMember,
    academiesByMember,
  } = useCare();

  const [baseMonth, setBaseMonth] = useState(globalMonthKey);
  const [compareMode, setCompareMode] = useState<CompareMode>('prev');
  const [customCompareMonth, setCustomCompareMonth] = useState(() => shiftMonthKey(globalMonthKey, -1));
  const [subTab, setSubTab] = useState<string>('overview');
  const [monthCache, setMonthCache] = useState<Record<string, Record<string, MemberMonthRecord>>>({});
  const [loadingCount, setLoadingCount] = useState(0);

  // Sync base month when user changes top global month selector
  useEffect(() => {
    setBaseMonth(globalMonthKey);
  }, [globalMonthKey]);

  // Reset sub-tab when switching primary category
  useEffect(() => {
    setSubTab('overview');
  }, [category]);

  const currentYear = new Date().getFullYear();
  const yearOptions = useMemo(() => {
    const arr: string[] = [];
    for (let y = currentYear - 3; y <= currentYear + 1; y++) arr.push(String(y));
    return arr;
  }, [currentYear]);

  const [baseYear, baseMon] = baseMonth.split('-');
  const [cmpYear, cmpMon] = customCompareMonth.split('-');

  // Determine which month keys are needed for the selected compare mode
  const trendMonthKeys = useMemo(() => {
    if (compareMode === 'prev') return [shiftMonthKey(baseMonth, -1), baseMonth];
    if (compareMode === 'custom') return [customCompareMonth, baseMonth];
    if (compareMode === '3m') return [-2, -1, 0].map((d) => shiftMonthKey(baseMonth, d));
    if (compareMode === '6m') return [-5, -4, -3, -2, -1, 0].map((d) => shiftMonthKey(baseMonth, d));
    // Full year Jan..Dec of baseYear
    return Array.from({ length: 12 }, (_, i) => `${baseYear}-${String(i + 1).padStart(2, '0')}`);
  }, [compareMode, baseMonth, customCompareMonth, baseYear]);

  const compareMonthKey = useMemo(() => {
    if (compareMode === 'custom') return customCompareMonth;
    return shiftMonthKey(baseMonth, -1);
  }, [compareMode, customCompareMonth, baseMonth]);

  // Lazily fetch any missing month keys (cached in fastCacheSync — 0ms on repeat!)
  useEffect(() => {
    if (!careUser || careUser.status === 'inactive') return;
    const needed = Array.from(new Set([...trendMonthKeys, baseMonth, compareMonthKey]));
    const toFetch: string[] = [];
    const hydrated: Record<string, Record<string, MemberMonthRecord>> = {};

    needed.forEach((mk) => {
      if (mk === globalMonthKey) {
        hydrated[mk] = recordsByMember;
        return;
      }
      if (monthCache[mk]) return;
      const cached = fastCacheSync.getRecords(mk);
      if (Object.keys(cached).length > 0) {
        hydrated[mk] = cached;
      }
      toFetch.push(mk);
    });

    if (Object.keys(hydrated).length > 0) {
      setMonthCache((prev) => ({ ...prev, ...hydrated }));
    }

    if (toFetch.length === 0) return;
    let cancelled = false;
    setLoadingCount((c) => c + toFetch.length);

    toFetch.forEach((mk) => {
      getDocs(query(collection(db, 'records'), where('monthKey', '==', mk)))
        .then((snap) => {
          if (cancelled) return;
          const map: Record<string, MemberMonthRecord> = {};
          snap.docs.forEach((d) => {
            const data = d.data() as MemberMonthRecord;
            map[data.memberId] = { ...data, id: d.id };
          });
          fastCacheSync.setRecords(mk, map);
          setMonthCache((prev) => ({ ...prev, [mk]: map }));
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setLoadingCount((c) => Math.max(0, c - 1));
        });
    });

    return () => {
      cancelled = true;
    };
  }, [trendMonthKeys, baseMonth, compareMonthKey, globalMonthKey, recordsByMember, careUser]);

  const getRecMap = (mk: string): Record<string, MemberMonthRecord> => {
    if (mk === globalMonthKey) return recordsByMember;
    return monthCache[mk] || fastCacheSync.getRecords(mk) || {};
  };

  const scopedMembers = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

  const baseSnap = useMemo(
    () => computeSnapshot(scopedMembers, getRecMap(baseMonth), baseMonth),
    [scopedMembers, monthCache, recordsByMember, globalMonthKey, baseMonth]
  );

  const cmpSnap = useMemo(
    () => computeSnapshot(scopedMembers, getRecMap(compareMonthKey), compareMonthKey),
    [scopedMembers, monthCache, recordsByMember, globalMonthKey, compareMonthKey]
  );

  const trendSnaps = useMemo(
    () =>
      trendMonthKeys.map((mk) => ({
        monthKey: mk,
        label: monthShortLabel(mk),
        snap: computeSnapshot(scopedMembers, getRecMap(mk), mk),
      })),
    [trendMonthKeys, scopedMembers, monthCache, recordsByMember, globalMonthKey]
  );

  // Per-Unit Breakdown for baseMonth
  const unitRows = useMemo(() => {
    const map = new Map<string, { label: string; members: Member[] }>();
    scopedMembers.forEach((m) => {
      const f = getMemberHierarchyFields(m, fullHierarchy);
      const label = `${f.area} · ${f.age} · G${stripPrefixNum(f.group)} · U${stripPrefixNum(f.unit)}`;
      const entry = map.get(m.unitId) || { label, members: [] };
      entry.members.push(m);
      map.set(m.unitId, entry);
    });
    const baseRecs = getRecMap(baseMonth);
    return Array.from(map.entries()).map(([unitId, entry]) => ({
      unitId,
      label: entry.label,
      snap: computeSnapshot(entry.members, baseRecs, baseMonth),
      members: entry.members,
    }));
  }, [scopedMembers, fullHierarchy, monthCache, recordsByMember, globalMonthKey, baseMonth]);

  // Reason Breakdown for Attendance
  const reasonStats = useMemo(() => {
    const baseRecs = getRecMap(baseMonth);
    const nonCounts = new Map<string, number>();
    const attCounts = new Map<string, number>();
    let nonTotal = 0;
    let attTotal = 0;
    scopedMembers.forEach((m) => {
      const r = baseRecs[m.id];
      if (r?.reasonNonattendance) {
        const key = r.reasonNonattendance.split(':')[0].trim();
        nonCounts.set(key, (nonCounts.get(key) || 0) + 1);
        nonTotal += 1;
      }
      if (r?.reasonAttendance) {
        const key = r.reasonAttendance.split(':')[0].trim();
        attCounts.set(key, (attCounts.get(key) || 0) + 1);
        attTotal += 1;
      }
    });
    const toList = (map: Map<string, number>, groups: typeof NON_ATTENDANCE_REASON_GROUPS) =>
      Array.from(map.entries())
        .map(([code, count]) => ({
          code,
          count,
          label: getReasonCodeMeta(code, groups)?.label || code,
        }))
        .sort((a, b) => b.count - a.count);
    return {
      nonTotal,
      attTotal,
      nonList: toList(nonCounts, NON_ATTENDANCE_REASON_GROUPS),
      attList: toList(attCounts, ATTENDANCE_REASON_GROUPS),
    };
  }, [scopedMembers, monthCache, recordsByMember, globalMonthKey, baseMonth]);

  // Academy Section Analytics helper
  const computeAcademyBreakdown = (
    field: 'elohim' | 'preachingAcademy',
    sections: AcademySectionDef[]
  ) => {
    const totalMembers = scopedMembers.length;
    const perMemberPct: number[] = [];
    let grandStamps = 0;
    let grandSlots = 0;
    let completedSubjects = 0;
    let totalSubjects = 0;

    const sectionStats = sections.map((sec) => {
      let stamps = 0;
      let secCompleted = 0;
      const maxSlots = totalMembers * sec.items.length * ACADEMY_SLOT_KEYS.length;
      scopedMembers.forEach((m) => {
        const rec = academiesByMember[m.id] as MemberAcademyRecord | undefined;
        const map = rec?.[field] || {};
        sec.items.forEach((item) => {
          const slots = map[item.key];
          let done = 0;
          if (slots) {
            ACADEMY_SLOT_KEYS.forEach((sk) => {
              if (slots[sk]?.checked) done += 1;
            });
          }
          stamps += done;
          if (done === ACADEMY_SLOT_KEYS.length) secCompleted += 1;
        });
      });
      grandStamps += stamps;
      grandSlots += maxSlots;
      completedSubjects += secCompleted;
      totalSubjects += totalMembers * sec.items.length;
      return {
        id: sec.id,
        label: sec.label,
        stamps,
        maxSlots,
        completed: secCompleted,
        maxSubjects: totalMembers * sec.items.length,
        pct: pct(stamps, maxSlots),
      };
    });

    const totalItemSlots = sections.reduce((sum, s) => sum + s.items.length * ACADEMY_SLOT_KEYS.length, 0);
    const brackets = [
      { label: '0% (Not Started)', min: 0, max: 0, count: 0, barCls: 'bg-rose-500' },
      { label: '1% – 24%', min: 1, max: 24, count: 0, barCls: 'bg-amber-500' },
      { label: '25% – 49%', min: 25, max: 49, count: 0, barCls: 'bg-sky-500' },
      { label: '50% – 74%', min: 50, max: 74, count: 0, barCls: 'bg-violet-500' },
      { label: '75% – 99%', min: 75, max: 99, count: 0, barCls: 'bg-indigo-600' },
      { label: '100% Completed', min: 100, max: 100, count: 0, barCls: 'bg-emerald-600' },
    ];

    scopedMembers.forEach((m) => {
      const rec = academiesByMember[m.id] as MemberAcademyRecord | undefined;
      const map = rec?.[field] || {};
      let done = 0;
      sections.forEach((sec) => {
        sec.items.forEach((item) => {
          const slots = map[item.key];
          if (slots) {
            ACADEMY_SLOT_KEYS.forEach((sk) => {
              if (slots[sk]?.checked) done += 1;
            });
          }
        });
      });
      const mp = pct(done, totalItemSlots);
      perMemberPct.push(mp);
      const b = brackets.find((br) => mp >= br.min && mp <= br.max);
      if (b) b.count += 1;
    });

    return {
      totalMembers,
      overallPct: pct(grandStamps, grandSlots),
      grandStamps,
      grandSlots,
      completedSubjects,
      totalSubjects,
      sectionStats,
      brackets,
    };
  };

  const elohimStats = useMemo(
    () => (category === 'elohim' ? computeAcademyBreakdown('elohim', ELOHIM_SECTIONS) : null),
    [category, scopedMembers, academiesByMember]
  );

  const paStats = useMemo(
    () => (category === 'preaching_academy' ? computeAcademyBreakdown('preachingAcademy', PREACHING_ACADEMY_SECTIONS) : null),
    [category, scopedMembers, academiesByMember]
  );

  const categoryMenu: { id: InputSubTab; label: string; icon: React.ReactNode; activeCls: string }[] = [
    { id: 'attendance', label: 'Attendance', icon: <CalendarCheck2 className="w-3.5 h-3.5" />, activeCls: 'from-violet-700 to-purple-800 border-amber-300' },
    { id: 'sabbath_school', label: 'Sabbath School', icon: <BookMarked className="w-3.5 h-3.5" />, activeCls: 'from-purple-700 to-fuchsia-800 border-amber-300' },
    { id: 'tithe', label: 'Tithe', icon: <Coins className="w-3.5 h-3.5" />, activeCls: 'from-amber-600 to-orange-600 border-amber-200' },
    { id: 'preaching', label: 'Preaching', icon: <Megaphone className="w-3.5 h-3.5" />, activeCls: 'from-sky-600 to-blue-700 border-amber-300' },
    { id: 'elohim', label: 'Elohim Academy', icon: <GraduationCap className="w-3.5 h-3.5" />, activeCls: 'from-indigo-900 to-pink-700 border-amber-300' },
    { id: 'preaching_academy', label: 'Preaching Academy', icon: <BookOpen className="w-3.5 h-3.5" />, activeCls: 'from-teal-700 to-emerald-700 border-amber-300' },
    { id: 'visit', label: 'Visit', icon: <Home className="w-3.5 h-3.5" />, activeCls: 'from-rose-700 to-pink-700 border-amber-300' },
  ];

  const subTabsForCategory = useMemo(() => {
    if (category === 'attendance') {
      return [
        { id: 'overview', label: 'Progress & %' },
        { id: 'codes', label: 'Code Groups' },
        { id: 'reasons', label: 'Reasons' },
        { id: 'units', label: 'By Unit' },
        { id: 'compare', label: 'Compare Trend' },
      ];
    }
    if (category === 'preaching') {
      return [
        { id: 'overview', label: 'Activity Bands' },
        { id: 'codes', label: 'Code Groups' },
        { id: 'mae', label: 'M / A / E' },
        { id: 'units', label: 'By Unit' },
        { id: 'compare', label: 'Compare Trend' },
      ];
    }
    if (category === 'elohim' || category === 'preaching_academy') {
      return [
        { id: 'overview', label: 'Sections Progress' },
        { id: 'brackets', label: 'Completion %' },
        { id: 'units', label: 'By Unit' },
      ];
    }
    return [
      { id: 'overview', label: 'Progress & %' },
      { id: 'units', label: 'By Unit' },
      { id: 'compare', label: 'Compare Trend' },
    ];
  }, [category]);

  const isMonthly = category !== 'elohim' && category !== 'preaching_academy';

  const compareLabel = `${monthShortLabel(compareMonthKey)} → ${monthShortLabel(baseMonth)}`;

  return (
    <div className="space-y-3">
      {/* Header + Exact 7-Item Category Menu (matches Input list!) */}
      <div className="care-card rounded-3xl p-3 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-indigo-950 via-purple-800 to-amber-700 border border-amber-300 flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5 text-amber-200" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black leading-tight text-indigo-950">
                Analytics Hub
              </h2>
              <p className="text-[10px] font-bold text-slate-600">
                Progress · Percentages · Totals · Year + Month Compare ({scopedMembers.length} members)
              </p>
            </div>
          </div>
          {loadingCount > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 border border-amber-400 text-amber-900 text-[10px] font-extrabold">
              <span className="w-2.5 h-2.5 rounded-full border-2 border-amber-600 border-t-transparent animate-spin" />
              Loading months...
            </span>
          )}
        </div>

        {/* Same 7-Item Category Strip as Input */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {categoryMenu.map((item) => {
            const active = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onCategoryChange(item.id)}
                className={`px-3 py-1.5 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 transition-all ${
                  active
                    ? `bg-gradient-to-r ${item.activeCls} text-amber-50 shadow-sm`
                    : 'bg-white border-purple-200 text-indigo-950 hover:border-amber-400'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Year + Month Compare Controls (for monthly categories) */}
        {isMonthly && (
          <div className="pt-2 border-t border-purple-100 flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1">
              <span className="text-[10px] font-extrabold uppercase text-slate-500">Base:</span>
              <CuteSelect
                value={baseYear}
                onChange={(y) => setBaseMonth(`${y}-${baseMon}`)}
                tone="royal"
                size="xs"
                options={yearOptions.map((y) => ({ value: y, label: y }))}
              />
              <CuteSelect
                value={baseMon}
                onChange={(m) => setBaseMonth(`${baseYear}-${m}`)}
                tone="violet"
                size="xs"
                options={MONTHS_SHORT.map((mn, i) => ({
                  value: String(i + 1).padStart(2, '0'),
                  label: mn,
                }))}
              />
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'prev', label: 'vs Prev' },
                  { id: '3m', label: '3 Months' },
                  { id: '6m', label: '6 Months' },
                  { id: 'year', label: `Full Year (${baseYear})` },
                  { id: 'custom', label: 'Custom Y+M' },
                ] as { id: CompareMode; label: string }[]
              ).map((cm) => (
                <button
                  key={cm.id}
                  type="button"
                  onClick={() => setCompareMode(cm.id)}
                  className={`px-2.5 py-1 rounded-lg border text-[10px] font-extrabold cursor-pointer ${
                    compareMode === cm.id
                      ? 'bg-indigo-950 border-amber-400 text-amber-200'
                      : 'bg-purple-50 border-purple-200 text-indigo-950 hover:border-amber-400'
                  }`}
                >
                  {cm.label}
                </button>
              ))}
            </div>

            {compareMode === 'custom' && (
              <div className="inline-flex items-center gap-1">
                <span className="text-[10px] font-extrabold uppercase text-amber-700">vs:</span>
                <CuteSelect
                  value={cmpYear}
                  onChange={(y) => setCustomCompareMonth(`${y}-${cmpMon}`)}
                  tone="amber"
                  size="xs"
                  options={yearOptions.map((y) => ({ value: y, label: y }))}
                />
                <CuteSelect
                  value={cmpMon}
                  onChange={(m) => setCustomCompareMonth(`${cmpYear}-${m}`)}
                  tone="amber"
                  size="xs"
                  options={MONTHS_SHORT.map((mn, i) => ({
                    value: String(i + 1).padStart(2, '0'),
                    label: mn,
                  }))}
                />
              </div>
            )}

            <span className="ml-auto text-[10px] font-extrabold text-violet-700 inline-flex items-center gap-1">
              <TrendingUp className="w-3 h-3" />
              {compareLabel}
            </span>
          </div>
        )}
      </div>

      {/* Sub-list Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {subTabsForCategory.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3 py-1.5 rounded-xl border text-[11px] font-extrabold whitespace-nowrap cursor-pointer shrink-0 ${
              subTab === t.id
                ? 'bg-amber-400 border-amber-500 text-indigo-950 shadow-xs'
                : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ===================== ATTENDANCE ===================== */}
      {category === 'attendance' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {[
              { label: 'Members', val: baseSnap.members, cmp: cmpSnap.members, p: 100, cls: 'border-l-indigo-900', inv: false },
              { label: '1W+ Active', val: baseSnap.att1W, cmp: cmpSnap.att1W, p: pct(baseSnap.att1W, baseSnap.members), cls: 'border-l-emerald-500', inv: false },
              { label: '4W+ Faithful', val: baseSnap.att4W, cmp: cmpSnap.att4W, p: pct(baseSnap.att4W, baseSnap.members), cls: 'border-l-violet-600', inv: false },
              { label: '0W Absent', val: baseSnap.att0W, cmp: cmpSnap.att0W, p: pct(baseSnap.att0W, baseSnap.members), cls: 'border-l-rose-500', inv: true },
              { label: 'Total Sessions', val: baseSnap.attSessions, cmp: cmpSnap.attSessions, p: -1, cls: 'border-l-amber-500', inv: false },
            ].map((k) => (
              <div key={k.label} className={`care-card rounded-2xl p-3 border-l-4 ${k.cls} space-y-1`}>
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-extrabold uppercase text-slate-500">{k.label}</span>
                  <DeltaBadge current={k.val} compare={k.cmp} invert={k.inv} />
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-black text-indigo-950 tabular-nums">{k.val}</span>
                  {k.p >= 0 && <span className="text-xs font-extrabold text-violet-700 tabular-nums">{k.p}%</span>}
                </div>
              </div>
            ))}
          </div>

          {subTab === 'overview' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Attendance Progress Breakdown ({monthShortLabel(baseMonth)})</h3>
              <ProgressBarRow label="1W+ (Attended at least once)" value={baseSnap.att1W} total={baseSnap.members} barCls="bg-emerald-500" rightExtra={<DeltaBadge current={baseSnap.att1W} compare={cmpSnap.att1W} />} />
              <ProgressBarRow label="4W+ (Attended 4+ times)" value={baseSnap.att4W} total={baseSnap.members} barCls="bg-violet-600" rightExtra={<DeltaBadge current={baseSnap.att4W} compare={cmpSnap.att4W} />} />
              <ProgressBarRow label="1–3W (Partial month)" value={Math.max(0, baseSnap.att1W - baseSnap.att4W)} total={baseSnap.members} barCls="bg-sky-500" />
              <ProgressBarRow label="0W (Zero attendance)" value={baseSnap.att0W} total={baseSnap.members} barCls="bg-rose-500" rightExtra={<DeltaBadge current={baseSnap.att0W} compare={cmpSnap.att0W} invert />} />
            </div>
          )}

          {subTab === 'codes' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Worship Code Groups ({baseSnap.attSessions} total entries)</h3>
              <ProgressBarRow label="Full Attendance (1)" value={baseSnap.attFull} total={baseSnap.attSessions} barCls="bg-emerald-600" rightExtra={<DeltaBadge current={baseSnap.attFull} compare={cmpSnap.attFull} />} />
              <ProgressBarRow label="Partial / Late (121–127)" value={baseSnap.attPartial} total={baseSnap.attSessions} barCls="bg-amber-500" rightExtra={<DeltaBadge current={baseSnap.attPartial} compare={cmpSnap.attPartial} invert />} />
              <ProgressBarRow label="Another Church (3, 32)" value={baseSnap.attOther} total={baseSnap.attSessions} barCls="bg-sky-600" />
              <ProgressBarRow label="Individual Worship (211+)" value={baseSnap.attIndividual} total={baseSnap.attSessions} barCls="bg-violet-600" />
            </div>
          )}

          {subTab === 'reasons' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="care-card rounded-3xl p-4 space-y-2.5">
                <h3 className="text-sm font-black">Reason for Nonattendance ({reasonStats.nonTotal})</h3>
                {reasonStats.nonList.length === 0 ? (
                  <p className="text-xs font-semibold text-slate-500">No nonattendance reasons recorded.</p>
                ) : (
                  reasonStats.nonList.map((r) => (
                    <ProgressBarRow key={r.code} label={`${r.code} · ${r.label}`} value={r.count} total={reasonStats.nonTotal} barCls="bg-rose-500" />
                  ))
                )}
              </div>
              <div className="care-card rounded-3xl p-4 space-y-2.5">
                <h3 className="text-sm font-black">Reason for Attendance ({reasonStats.attTotal})</h3>
                {reasonStats.attList.length === 0 ? (
                  <p className="text-xs font-semibold text-slate-500">No attendance return reasons recorded.</p>
                ) : (
                  reasonStats.attList.map((r) => (
                    <ProgressBarRow key={r.code} label={`${r.code} · ${r.label}`} value={r.count} total={reasonStats.attTotal} barCls="bg-emerald-500" />
                  ))
                )}
              </div>
            </div>
          )}

          {subTab === 'units' && (
            <div className="care-card rounded-3xl p-4 space-y-2.5">
              <h3 className="text-sm font-black">Unit-wise Attendance % ({unitRows.length} units)</h3>
              <div className="space-y-2.5">
                {[...unitRows]
                  .sort((a, b) => pct(b.snap.att4W, b.snap.members) - pct(a.snap.att4W, a.snap.members))
                  .map((u) => (
                    <ProgressBarRow
                      key={u.unitId}
                      label={u.label}
                      sublabel={`${u.snap.members} members · 1W: ${u.snap.att1W} · 4W: ${u.snap.att4W} · 0W: ${u.snap.att0W}`}
                      value={u.snap.att4W}
                      total={u.snap.members}
                      barCls="bg-violet-600"
                    />
                  ))}
              </div>
            </div>
          )}

          {subTab === 'compare' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">4W+ &amp; 1W+ Comparison Trend</h3>
              <TrendBarChart
                points={trendSnaps.map((t) => ({ label: t.label, value: t.snap.att1W }))}
                color="#7c3aed"
              />
              <StickyTableScroll>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-indigo-950 text-amber-50">
                      <th className="px-3 py-2 text-left font-extrabold">Month</th>
                      <th className="px-3 py-2 text-center font-extrabold">1W+ (%)</th>
                      <th className="px-3 py-2 text-center font-extrabold">4W+ (%)</th>
                      <th className="px-3 py-2 text-center font-extrabold">0W (%)</th>
                      <th className="px-3 py-2 text-center font-extrabold">Sessions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trendSnaps.map((t) => (
                      <tr key={t.monthKey} className="border-b border-purple-100">
                        <td className="px-3 py-2 font-extrabold text-indigo-950 whitespace-nowrap">{t.label}</td>
                        <td className="px-3 py-2 text-center font-bold text-emerald-700 tabular-nums">{t.snap.att1W} ({pct(t.snap.att1W, t.snap.members)}%)</td>
                        <td className="px-3 py-2 text-center font-bold text-violet-700 tabular-nums">{t.snap.att4W} ({pct(t.snap.att4W, t.snap.members)}%)</td>
                        <td className="px-3 py-2 text-center font-bold text-rose-700 tabular-nums">{t.snap.att0W} ({pct(t.snap.att0W, t.snap.members)}%)</td>
                        <td className="px-3 py-2 text-center font-black tabular-nums">{t.snap.attSessions}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </StickyTableScroll>
            </div>
          )}
        </div>
      )}

      {/* ===================== SABBATH SCHOOL ===================== */}
      {category === 'sabbath_school' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {[
              { label: 'Members', val: baseSnap.members, cmp: cmpSnap.members, cls: 'border-l-indigo-900', inv: false },
              { label: '0W', val: baseSnap.ss0, cmp: cmpSnap.ss0, cls: 'border-l-rose-500', inv: true },
              { label: '1W', val: baseSnap.ss1, cmp: cmpSnap.ss1, cls: 'border-l-amber-500', inv: false },
              { label: '2W', val: baseSnap.ss2, cmp: cmpSnap.ss2, cls: 'border-l-sky-500', inv: false },
              { label: '3W', val: baseSnap.ss3, cmp: cmpSnap.ss3, cls: 'border-l-violet-500', inv: false },
              { label: '4W+', val: baseSnap.ss4p, cmp: cmpSnap.ss4p, cls: 'border-l-emerald-500', inv: false },
            ].map((k) => (
              <div key={k.label} className={`care-card rounded-2xl p-3 border-l-4 ${k.cls} space-y-1`}>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase text-slate-500">{k.label}</span>
                  <DeltaBadge current={k.val} compare={k.cmp} invert={k.inv} />
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-xl font-black text-indigo-950 tabular-nums">{k.val}</span>
                  <span className="text-[11px] font-extrabold text-violet-700 tabular-nums">{pct(k.val, baseSnap.members)}%</span>
                </div>
              </div>
            ))}
          </div>

          {subTab === 'overview' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Sabbath School Distribution ({baseSnap.ssTotalTicks} total ticks)</h3>
              <ProgressBarRow label="0W" value={baseSnap.ss0} total={baseSnap.members} barCls="bg-rose-500" rightExtra={<DeltaBadge current={baseSnap.ss0} compare={cmpSnap.ss0} invert />} />
              <ProgressBarRow label="1W" value={baseSnap.ss1} total={baseSnap.members} barCls="bg-amber-500" rightExtra={<DeltaBadge current={baseSnap.ss1} compare={cmpSnap.ss1} />} />
              <ProgressBarRow label="2W" value={baseSnap.ss2} total={baseSnap.members} barCls="bg-sky-500" rightExtra={<DeltaBadge current={baseSnap.ss2} compare={cmpSnap.ss2} />} />
              <ProgressBarRow label="3W" value={baseSnap.ss3} total={baseSnap.members} barCls="bg-violet-600" rightExtra={<DeltaBadge current={baseSnap.ss3} compare={cmpSnap.ss3} />} />
              <ProgressBarRow label="4W+" value={baseSnap.ss4p} total={baseSnap.members} barCls="bg-emerald-600" rightExtra={<DeltaBadge current={baseSnap.ss4p} compare={cmpSnap.ss4p} />} />
            </div>
          )}

          {subTab === 'units' && (
            <div className="care-card rounded-3xl p-4 space-y-2.5">
              <h3 className="text-sm font-black">Unit-wise Sabbath School (4W+ %)</h3>
              {[...unitRows]
                .sort((a, b) => pct(b.snap.ss4p, b.snap.members) - pct(a.snap.ss4p, a.snap.members))
                .map((u) => (
                  <ProgressBarRow
                    key={u.unitId}
                    label={u.label}
                    sublabel={`0W:${u.snap.ss0} · 1W:${u.snap.ss1} · 2W:${u.snap.ss2} · 3W:${u.snap.ss3} · 4W+:${u.snap.ss4p}`}
                    value={u.snap.ss4p}
                    total={u.snap.members}
                    barCls="bg-emerald-600"
                  />
                ))}
            </div>
          )}

          {subTab === 'compare' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Sabbath School Total Ticks Trend</h3>
              <TrendBarChart
                points={trendSnaps.map((t) => ({ label: t.label, value: t.snap.ssTotalTicks }))}
                color="#059669"
              />
              <StickyTableScroll>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-indigo-950 text-amber-50">
                      <th className="px-3 py-2 text-left font-extrabold">Month</th>
                      <th className="px-3 py-2 text-center font-extrabold">0W</th>
                      <th className="px-3 py-2 text-center font-extrabold">1W</th>
                      <th className="px-3 py-2 text-center font-extrabold">2W</th>
                      <th className="px-3 py-2 text-center font-extrabold">3W</th>
                      <th className="px-3 py-2 text-center font-extrabold">4W+</th>
                      <th className="px-3 py-2 text-center font-extrabold">Ticks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trendSnaps.map((t) => (
                      <tr key={t.monthKey} className="border-b border-purple-100">
                        <td className="px-3 py-2 font-extrabold text-indigo-950 whitespace-nowrap">{t.label}</td>
                        <td className="px-3 py-2 text-center font-bold text-rose-700">{t.snap.ss0}</td>
                        <td className="px-3 py-2 text-center font-bold text-amber-700">{t.snap.ss1}</td>
                        <td className="px-3 py-2 text-center font-bold text-sky-700">{t.snap.ss2}</td>
                        <td className="px-3 py-2 text-center font-bold text-violet-700">{t.snap.ss3}</td>
                        <td className="px-3 py-2 text-center font-bold text-emerald-700">{t.snap.ss4p}</td>
                        <td className="px-3 py-2 text-center font-black tabular-nums">{t.snap.ssTotalTicks}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </StickyTableScroll>
            </div>
          )}
        </div>
      )}

      {/* ===================== TITHE ===================== */}
      {category === 'tithe' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {[
              { label: 'Members', val: baseSnap.members, cmp: cmpSnap.members, p: 100, cls: 'border-l-indigo-900', inv: false },
              { label: 'Tithers', val: baseSnap.tithers, cmp: cmpSnap.tithers, p: pct(baseSnap.tithers, baseSnap.members), cls: 'border-l-emerald-500', inv: false },
              { label: 'Non-Tithers', val: baseSnap.nonTithers, cmp: cmpSnap.nonTithers, p: pct(baseSnap.nonTithers, baseSnap.members), cls: 'border-l-rose-500', inv: true },
              { label: 'Paid Weeks', val: baseSnap.tithePaidWeeks, cmp: cmpSnap.tithePaidWeeks, p: -1, cls: 'border-l-amber-500', inv: false },
            ].map((k) => (
              <div key={k.label} className={`care-card rounded-2xl p-3 border-l-4 ${k.cls} space-y-1`}>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase text-slate-500">{k.label}</span>
                  <DeltaBadge current={k.val} compare={k.cmp} invert={k.inv} />
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-black text-indigo-950 tabular-nums">{k.val}</span>
                  {k.p >= 0 && <span className="text-xs font-extrabold text-violet-700 tabular-nums">{k.p}%</span>}
                </div>
              </div>
            ))}
          </div>

          {subTab === 'overview' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Tithe Progress</h3>
              <ProgressBarRow label="Tithers (Paid at least 1 week)" value={baseSnap.tithers} total={baseSnap.members} barCls="bg-emerald-600" rightExtra={<DeltaBadge current={baseSnap.tithers} compare={cmpSnap.tithers} />} />
              <ProgressBarRow label="Non-Tithers (0 weeks)" value={baseSnap.nonTithers} total={baseSnap.members} barCls="bg-rose-500" rightExtra={<DeltaBadge current={baseSnap.nonTithers} compare={cmpSnap.nonTithers} invert />} />
            </div>
          )}

          {subTab === 'units' && (
            <div className="care-card rounded-3xl p-4 space-y-2.5">
              <h3 className="text-sm font-black">Unit-wise Tithe %</h3>
              {[...unitRows]
                .sort((a, b) => pct(b.snap.tithers, b.snap.members) - pct(a.snap.tithers, a.snap.members))
                .map((u) => (
                  <ProgressBarRow key={u.unitId} label={u.label} sublabel={`${u.snap.tithers} / ${u.snap.members} · ${u.snap.tithePaidWeeks} weeks`} value={u.snap.tithers} total={u.snap.members} barCls="bg-amber-500" />
                ))}
            </div>
          )}

          {subTab === 'compare' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Tithers Trend</h3>
              <TrendBarChart
                points={trendSnaps.map((t) => ({ label: t.label, value: t.snap.tithers }))}
                color="#d97706"
              />
              <StickyTableScroll>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-indigo-950 text-amber-50">
                      <th className="px-3 py-2 text-left font-extrabold">Month</th>
                      <th className="px-3 py-2 text-center font-extrabold">Tithers (%)</th>
                      <th className="px-3 py-2 text-center font-extrabold">Non-Tithers</th>
                      <th className="px-3 py-2 text-center font-extrabold">Paid Weeks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trendSnaps.map((t) => (
                      <tr key={t.monthKey} className="border-b border-purple-100">
                        <td className="px-3 py-2 font-extrabold text-indigo-950 whitespace-nowrap">{t.label}</td>
                        <td className="px-3 py-2 text-center font-bold text-emerald-700">{t.snap.tithers} ({pct(t.snap.tithers, t.snap.members)}%)</td>
                        <td className="px-3 py-2 text-center font-bold text-rose-700">{t.snap.nonTithers}</td>
                        <td className="px-3 py-2 text-center font-black tabular-nums">{t.snap.tithePaidWeeks}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </StickyTableScroll>
            </div>
          )}
        </div>
      )}

      {/* ===================== PREACHING ===================== */}
      {category === 'preaching' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {[
              { label: 'Active (1+d)', val: baseSnap.pActive, cmp: cmpSnap.pActive, p: pct(baseSnap.pActive, baseSnap.members), cls: 'border-l-sky-500', inv: false },
              { label: 'Preaching 0', val: baseSnap.p0, cmp: cmpSnap.p0, p: pct(baseSnap.p0, baseSnap.members), cls: 'border-l-rose-500', inv: true },
              { label: 'Total Days', val: baseSnap.pDays, cmp: cmpSnap.pDays, p: -1, cls: 'border-l-violet-600', inv: false },
              { label: 'Total Sessions', val: baseSnap.pSessions, cmp: cmpSnap.pSessions, p: -1, cls: 'border-l-emerald-500', inv: false },
              { label: 'M / A / E', val: baseSnap.pM + baseSnap.pA + baseSnap.pE, cmp: cmpSnap.pM + cmpSnap.pA + cmpSnap.pE, p: -1, cls: 'border-l-amber-500', inv: false },
            ].map((k) => (
              <div key={k.label} className={`care-card rounded-2xl p-3 border-l-4 ${k.cls} space-y-1`}>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase text-slate-500">{k.label}</span>
                  <DeltaBadge current={k.val} compare={k.cmp} invert={k.inv} />
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-black text-indigo-950 tabular-nums">{k.val}</span>
                  {k.p >= 0 && <span className="text-xs font-extrabold text-violet-700 tabular-nums">{k.p}%</span>}
                </div>
              </div>
            ))}
          </div>

          {subTab === 'overview' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Preaching Days Activity Bands</h3>
              <ProgressBarRow label="0 Days" value={baseSnap.p0} total={baseSnap.members} barCls="bg-rose-500" rightExtra={<DeltaBadge current={baseSnap.p0} compare={cmpSnap.p0} invert />} />
              <ProgressBarRow label="1 ~ 4 Days" value={baseSnap.p1_4} total={baseSnap.members} barCls="bg-amber-500" />
              <ProgressBarRow label="5 ~ 8 Days" value={baseSnap.p5_8} total={baseSnap.members} barCls="bg-sky-500" />
              <ProgressBarRow label="9 ~ 12 Days" value={baseSnap.p9_12} total={baseSnap.members} barCls="bg-violet-600" />
              <ProgressBarRow label="12+ Days" value={baseSnap.p12p} total={baseSnap.members} barCls="bg-emerald-600" />
            </div>
          )}

          {subTab === 'codes' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Preaching Code Groups ({baseSnap.pSessions} sessions)</h3>
              <ProgressBarRow label="Preaching" value={baseSnap.pGrpPreaching} total={baseSnap.pSessions} barCls="bg-sky-600" />
              <ProgressBarRow label="Education / Management" value={baseSnap.pGrpEducation} total={baseSnap.pSessions} barCls="bg-emerald-600" />
              <ProgressBarRow label="Worship" value={baseSnap.pGrpWorship} total={baseSnap.pSessions} barCls="bg-violet-600" />
              <ProgressBarRow label="Admin" value={baseSnap.pGrpAdmin} total={baseSnap.pSessions} barCls="bg-amber-500" />
              <ProgressBarRow label="Temple" value={baseSnap.pGrpTemple} total={baseSnap.pSessions} barCls="bg-pink-600" />
            </div>
          )}

          {subTab === 'mae' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Morning / Afternoon / Evening Sessions</h3>
              <ProgressBarRow label="Morning (M)" value={baseSnap.pM} total={baseSnap.pSessions} barCls="bg-sky-500" rightExtra={<DeltaBadge current={baseSnap.pM} compare={cmpSnap.pM} />} />
              <ProgressBarRow label="Afternoon (A)" value={baseSnap.pA} total={baseSnap.pSessions} barCls="bg-amber-500" rightExtra={<DeltaBadge current={baseSnap.pA} compare={cmpSnap.pA} />} />
              <ProgressBarRow label="Evening (E)" value={baseSnap.pE} total={baseSnap.pSessions} barCls="bg-violet-600" rightExtra={<DeltaBadge current={baseSnap.pE} compare={cmpSnap.pE} />} />
            </div>
          )}

          {subTab === 'units' && (
            <div className="care-card rounded-3xl p-4 space-y-2.5">
              <h3 className="text-sm font-black">Unit-wise Preaching Active %</h3>
              {[...unitRows]
                .sort((a, b) => pct(b.snap.pActive, b.snap.members) - pct(a.snap.pActive, a.snap.members))
                .map((u) => (
                  <ProgressBarRow key={u.unitId} label={u.label} sublabel={`Active: ${u.snap.pActive}/${u.snap.members} · Days: ${u.snap.pDays} · Sessions: ${u.snap.pSessions}`} value={u.snap.pActive} total={u.snap.members} barCls="bg-sky-600" />
                ))}
            </div>
          )}

          {subTab === 'compare' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Preaching Days Trend</h3>
              <TrendBarChart
                points={trendSnaps.map((t) => ({ label: t.label, value: t.snap.pDays }))}
                color="#0284c7"
              />
              <StickyTableScroll>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-indigo-950 text-amber-50">
                      <th className="px-3 py-2 text-left font-extrabold">Month</th>
                      <th className="px-3 py-2 text-center font-extrabold">Active (%)</th>
                      <th className="px-3 py-2 text-center font-extrabold">0d</th>
                      <th className="px-3 py-2 text-center font-extrabold">Days</th>
                      <th className="px-3 py-2 text-center font-extrabold">Sessions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trendSnaps.map((t) => (
                      <tr key={t.monthKey} className="border-b border-purple-100">
                        <td className="px-3 py-2 font-extrabold text-indigo-950 whitespace-nowrap">{t.label}</td>
                        <td className="px-3 py-2 text-center font-bold text-sky-700">{t.snap.pActive} ({pct(t.snap.pActive, t.snap.members)}%)</td>
                        <td className="px-3 py-2 text-center font-bold text-rose-700">{t.snap.p0}</td>
                        <td className="px-3 py-2 text-center font-black tabular-nums">{t.snap.pDays}</td>
                        <td className="px-3 py-2 text-center font-bold tabular-nums">{t.snap.pSessions}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </StickyTableScroll>
            </div>
          )}
        </div>
      )}

      {/* ===================== ELOHIM & PREACHING ACADEMIES ===================== */}
      {(category === 'elohim' || category === 'preaching_academy') && (() => {
        const st = category === 'elohim' ? elohimStats : paStats;
        if (!st) return null;
        const barColor = category === 'elohim' ? 'bg-indigo-600' : 'bg-teal-600';
        const sections = category === 'elohim' ? ELOHIM_SECTIONS : PREACHING_ACADEMY_SECTIONS;
        const field = category === 'elohim' ? 'elohim' : 'preachingAcademy';
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="care-card rounded-2xl p-3 border-l-4 border-l-indigo-900">
                <span className="text-[10px] font-extrabold uppercase text-slate-500">Members</span>
                <p className="text-2xl font-black text-indigo-950 tabular-nums">{st.totalMembers}</p>
              </div>
              <div className="care-card rounded-2xl p-3 border-l-4 border-l-violet-600">
                <span className="text-[10px] font-extrabold uppercase text-slate-500">Overall Progress</span>
                <p className="text-2xl font-black text-violet-700 tabular-nums">{st.overallPct}%</p>
              </div>
              <div className="care-card rounded-2xl p-3 border-l-4 border-l-emerald-500">
                <span className="text-[10px] font-extrabold uppercase text-slate-500">Total Stamps</span>
                <p className="text-2xl font-black text-emerald-700 tabular-nums">{st.grandStamps}</p>
              </div>
              <div className="care-card rounded-2xl p-3 border-l-4 border-l-amber-500">
                <span className="text-[10px] font-extrabold uppercase text-slate-500">Completed Subjects</span>
                <p className="text-2xl font-black text-amber-700 tabular-nums">{st.completedSubjects}</p>
              </div>
            </div>

            {subTab === 'overview' && (
              <div className="care-card rounded-3xl p-4 space-y-3">
                <h3 className="text-sm font-black">
                  {category === 'elohim' ? 'Elohim Academy Sections' : 'Preaching Academy Books 1–8'}
                </h3>
                {st.sectionStats.map((sec) => (
                  <ProgressBarRow
                    key={sec.id}
                    label={sec.label}
                    sublabel={`${sec.completed} / ${sec.maxSubjects} subjects fully completed · ${sec.stamps} / ${sec.maxSlots} stamps`}
                    value={sec.stamps}
                    total={sec.maxSlots}
                    barCls={barColor}
                  />
                ))}
              </div>
            )}

            {subTab === 'brackets' && (
              <div className="care-card rounded-3xl p-4 space-y-3">
                <h3 className="text-sm font-black">Member Completion % Distribution</h3>
                {st.brackets.map((b) => (
                  <ProgressBarRow
                    key={b.label}
                    label={b.label}
                    value={b.count}
                    total={st.totalMembers}
                    barCls={b.barCls}
                  />
                ))}
              </div>
            )}

            {subTab === 'units' && (
              <div className="care-card rounded-3xl p-4 space-y-2.5">
                <h3 className="text-sm font-black">Unit-wise Academy Progress %</h3>
                {unitRows.map((u) => {
                  let done = 0;
                  let max = 0;
                  u.members.forEach((m) => {
                    const map = academiesByMember[m.id]?.[field] || {};
                    sections.forEach((sec) => {
                      sec.items.forEach((item) => {
                        max += ACADEMY_SLOT_KEYS.length;
                        const slots = map[item.key];
                        if (slots) {
                          ACADEMY_SLOT_KEYS.forEach((sk) => {
                            if (slots[sk]?.checked) done += 1;
                          });
                        }
                      });
                    });
                  });
                  return (
                    <ProgressBarRow
                      key={u.unitId}
                      label={u.label}
                      sublabel={`${done} / ${max} stamps`}
                      value={done}
                      total={max}
                      barCls={barColor}
                    />
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* ===================== VISIT ===================== */}
      {category === 'visit' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {[
              { label: 'Visited', val: baseSnap.vVisited, cmp: cmpSnap.vVisited, p: pct(baseSnap.vVisited, baseSnap.members), cls: 'border-l-emerald-500', inv: false },
              { label: 'Visit 0', val: baseSnap.v0, cmp: cmpSnap.v0, p: pct(baseSnap.v0, baseSnap.members), cls: 'border-l-rose-500', inv: true },
              { label: 'Total Visits', val: baseSnap.vTotal, cmp: cmpSnap.vTotal, p: -1, cls: 'border-l-sky-500', inv: false },
              { label: 'Unity Visits', val: baseSnap.vUnity, cmp: cmpSnap.vUnity, p: -1, cls: 'border-l-violet-600', inv: false },
            ].map((k) => (
              <div key={k.label} className={`care-card rounded-2xl p-3 border-l-4 ${k.cls} space-y-1`}>
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-extrabold uppercase text-slate-500">{k.label}</span>
                  <DeltaBadge current={k.val} compare={k.cmp} invert={k.inv} />
                </div>
                <div className="flex items-baseline justify-between">
                  <span className="text-2xl font-black text-indigo-950 tabular-nums">{k.val}</span>
                  {k.p >= 0 && <span className="text-xs font-extrabold text-violet-700 tabular-nums">{k.p}%</span>}
                </div>
              </div>
            ))}
          </div>

          {subTab === 'overview' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Visit Coverage</h3>
              <ProgressBarRow label="Visited (1+ week)" value={baseSnap.vVisited} total={baseSnap.members} barCls="bg-emerald-600" rightExtra={<DeltaBadge current={baseSnap.vVisited} compare={cmpSnap.vVisited} />} />
              <ProgressBarRow label="Visit 0 (Not yet visited)" value={baseSnap.v0} total={baseSnap.members} barCls="bg-rose-500" rightExtra={<DeltaBadge current={baseSnap.v0} compare={cmpSnap.v0} invert />} />
            </div>
          )}

          {subTab === 'units' && (
            <div className="care-card rounded-3xl p-4 space-y-2.5">
              <h3 className="text-sm font-black">Unit-wise Visit %</h3>
              {[...unitRows]
                .sort((a, b) => pct(b.snap.vVisited, b.snap.members) - pct(a.snap.vVisited, a.snap.members))
                .map((u) => (
                  <ProgressBarRow key={u.unitId} label={u.label} sublabel={`${u.snap.vVisited}/${u.snap.members} · Visits: ${u.snap.vTotal} · Unity: ${u.snap.vUnity}`} value={u.snap.vVisited} total={u.snap.members} barCls="bg-pink-600" />
                ))}
            </div>
          )}

          {subTab === 'compare' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Total Visits Trend</h3>
              <TrendBarChart
                points={trendSnaps.map((t) => ({ label: t.label, value: t.snap.vTotal }))}
                color="#e11d48"
              />
              <StickyTableScroll>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-indigo-950 text-amber-50">
                      <th className="px-3 py-2 text-left font-extrabold">Month</th>
                      <th className="px-3 py-2 text-center font-extrabold">Visited (%)</th>
                      <th className="px-3 py-2 text-center font-extrabold">Visit 0</th>
                      <th className="px-3 py-2 text-center font-extrabold">Visits</th>
                      <th className="px-3 py-2 text-center font-extrabold">Unity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trendSnaps.map((t) => (
                      <tr key={t.monthKey} className="border-b border-purple-100">
                        <td className="px-3 py-2 font-extrabold text-indigo-950 whitespace-nowrap">{t.label}</td>
                        <td className="px-3 py-2 text-center font-bold text-emerald-700">{t.snap.vVisited} ({pct(t.snap.vVisited, t.snap.members)}%)</td>
                        <td className="px-3 py-2 text-center font-bold text-rose-700">{t.snap.v0}</td>
                        <td className="px-3 py-2 text-center font-black tabular-nums">{t.snap.vTotal}</td>
                        <td className="px-3 py-2 text-center font-bold text-violet-700 tabular-nums">{t.snap.vUnity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </StickyTableScroll>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
