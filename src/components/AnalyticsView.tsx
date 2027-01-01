import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import { formatLifeNumber } from '../utils/lifeNumber';
import type { InputSubTab, Member, MemberAcademyRecord, MemberMonthRecord } from '../types/care';
import { computeMemberStats, getDaysInMonth, getMonthWeeks, shiftMonthKey } from '../utils/calendar';
import { isPreachingPresent } from '../utils/preachingCodes';
import { fastCacheSync } from '../utils/fastCache';
import {
  ELOHIM_SECTIONS,
  PREACHING_ACADEMY_SECTIONS,
  ACADEMY_SLOT_KEYS,
  type AcademySectionDef,
} from '../utils/academies';
import { getMemberHierarchyFields } from '../utils/scope';
import { getAgeOrderIndex, stripPrefixNum } from '../utils/ordering';
import { emitOpenMemberProfile } from '../utils/careEvents';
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
  ChevronDown,
  ChevronRight,
  Coins,
  GraduationCap,
  Home,
  Megaphone,
  Search,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';

interface AnalyticsViewProps {
  scope: ScopeSelection;
  category: InputSubTab;
  onCategoryChange: (next: InputSubTab) => void;
}

type CompareMode = 'weeks' | 'prev' | '3m' | '6m' | 'year' | 'custom';

interface MemberListModalState {
  title: string;
  haveLabel?: string;
  missingLabel?: string;
  haveMembers: Member[];
  missingMembers: Member[];
  initialTab?: 'have' | 'missing';
}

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

interface SnapshotSets {
  members: Member[];
  // Attendance (unique members)
  att1W: Member[];
  att4W: Member[];
  att1_3W: Member[];
  att0W: Member[];
  attFull: Member[];
  attPartial: Member[];
  attOther: Member[];
  attIndividual: Member[];
  // Sabbath School (unique members)
  ss0: Member[];
  ss1: Member[];
  ss2: Member[];
  ss3: Member[];
  ss4p: Member[];
  ssAny: Member[];
  // Tithe (unique members)
  tithers: Member[];
  nonTithers: Member[];
  // Preaching (unique members)
  pActive: Member[];
  p0: Member[];
  p1_4: Member[];
  p5_8: Member[];
  p9_12: Member[];
  p12p: Member[];
  pM: Member[];
  pA: Member[];
  pE: Member[];
  pGrpPreaching: Member[];
  pGrpEducation: Member[];
  pGrpWorship: Member[];
  pGrpAdmin: Member[];
  pGrpTemple: Member[];
  // Visit (unique members)
  vVisited: Member[];
  v0: Member[];
  vUnity: Member[];
}

function computeSnapshotSets(
  members: Member[],
  recMap: Record<string, MemberMonthRecord>,
  monthKey: string
): SnapshotSets {
  const weeks = getMonthWeeks(monthKey);
  const days = getDaysInMonth(monthKey);
  const s: SnapshotSets = {
    members,
    att1W: [], att4W: [], att1_3W: [], att0W: [],
    attFull: [], attPartial: [], attOther: [], attIndividual: [],
    ss0: [], ss1: [], ss2: [], ss3: [], ss4p: [], ssAny: [],
    tithers: [], nonTithers: [],
    pActive: [], p0: [], p1_4: [], p5_8: [], p9_12: [], p12p: [],
    pM: [], pA: [], pE: [],
    pGrpPreaching: [], pGrpEducation: [], pGrpWorship: [], pGrpAdmin: [], pGrpTemple: [],
    vVisited: [], v0: [], vUnity: [],
  };

  for (const m of members) {
    const rec = recMap[m.id];
    const st = computeMemberStats(rec, weeks, days);

    // Attendance
    if (st.attendanceTotal === 0) s.att0W.push(m);
    if (st.is1W) s.att1W.push(m);
    if (st.is4W) s.att4W.push(m);
    if (st.is1W && !st.is4W) s.att1_3W.push(m);
    if (st.attendanceByGroup.full > 0) s.attFull.push(m);
    if (st.attendanceByGroup.partial > 0) s.attPartial.push(m);
    if (st.attendanceByGroup.other_church > 0) s.attOther.push(m);
    if (st.attendanceByGroup.individual > 0) s.attIndividual.push(m);

    // Sabbath School
    const ss = countSSTicks(rec, monthKey);
    if (ss === 0) s.ss0.push(m);
    else {
      s.ssAny.push(m);
      if (ss === 1) s.ss1.push(m);
      else if (ss === 2) s.ss2.push(m);
      else if (ss === 3) s.ss3.push(m);
      else s.ss4p.push(m);
    }

    // Tithe
    if (st.tithePaidAny) s.tithers.push(m);
    else s.nonTithers.push(m);

    // Preaching
    const pd = st.preachingTotalDays;
    if (pd === 0) s.p0.push(m);
    else {
      s.pActive.push(m);
      if (pd <= 4) s.p1_4.push(m);
      else if (pd <= 8) s.p5_8.push(m);
      else if (pd <= 12) s.p9_12.push(m);
      else s.p12p.push(m);
    }
    if (st.preachingMorning > 0) s.pM.push(m);
    if (st.preachingAfternoon > 0) s.pA.push(m);
    if (st.preachingEvening > 0) s.pE.push(m);
    if (st.preachingByGroup.preaching > 0) s.pGrpPreaching.push(m);
    if (st.preachingByGroup.education > 0) s.pGrpEducation.push(m);
    if (st.preachingByGroup.worship > 0) s.pGrpWorship.push(m);
    if (st.preachingByGroup.admin > 0) s.pGrpAdmin.push(m);
    if (st.preachingByGroup.temple > 0) s.pGrpTemple.push(m);

    // Visit
    if (st.visitedAny) s.vVisited.push(m);
    else s.v0.push(m);
    if (st.unityVisitsCount > 0) s.vUnity.push(m);
  }

  return s;
}

const DeltaBadge: React.FC<{ current: number; compare: number; invert?: boolean }> = ({
  current,
  compare,
  invert = false,
}) => {
  const diff = current - compare;
  if (diff === 0) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-extrabold care-delta-neutral tabular-nums">
        0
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
    </span>
  );
};

const MemberPairRow: React.FC<{
  label: string;
  sublabel?: string;
  haveCount: number;
  total: number;
  barCls?: string;
  compareHave?: number;
  haveLabel?: string;
  missingLabel?: string;
  onClickHave: () => void;
  onClickMissing: () => void;
}> = ({
  label,
  sublabel,
  haveCount,
  total,
  barCls = 'bg-emerald-600',
  compareHave,
  haveLabel = 'Have',
  missingLabel = 'No',
  onClickHave,
  onClickMissing,
}) => {
  const missingCount = Math.max(0, total - haveCount);
  const p = pct(haveCount, total);
  return (
    <div className="space-y-1.5 p-2.5 rounded-2xl bg-slate-50 border border-purple-100 hover:border-amber-400 transition-colors">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="min-w-0">
          <span className="font-extrabold text-indigo-950 block">{label}</span>
          {sublabel && <span className="text-[10px] font-bold text-slate-500">{sublabel}</span>}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {typeof compareHave === 'number' && (
            <DeltaBadge current={haveCount} compare={compareHave} />
          )}
          <button
            type="button"
            onClick={onClickHave}
            className="px-2 py-0.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 border border-emerald-500 text-emerald-900 text-[11px] font-black tabular-nums cursor-pointer"
            title={`View ${haveLabel} members list`}
          >
            {haveLabel}: {haveCount} ({p}%)
          </button>
          <button
            type="button"
            onClick={onClickMissing}
            className="px-2 py-0.5 rounded-lg bg-rose-100 hover:bg-rose-200 border border-rose-400 text-rose-800 text-[11px] font-black tabular-nums cursor-pointer"
            title={`View ${missingLabel} members list`}
          >
            {missingLabel}: {missingCount} ({pct(missingCount, total)}%)
          </button>
        </div>
      </div>
      <div className="h-2 w-full rounded-full bg-rose-200 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barCls}`}
          style={{ width: `${Math.min(100, Math.max(0, p))}%` }}
        />
      </div>
    </div>
  );
};

const KpiCard: React.FC<{
  label: string;
  count: number;
  total: number;
  compare?: number;
  invert?: boolean;
  borderCls: string;
  onClick: () => void;
}> = ({ label, count, total, compare, invert, borderCls, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`care-card rounded-2xl p-3 border-l-4 ${borderCls} space-y-1 text-left cursor-pointer hover:ring-2 hover:ring-amber-400 transition-all`}
    title={`Click to view ${label} members list`}
  >
    <div className="flex items-center justify-between gap-1">
      <span className="text-[10px] font-extrabold uppercase text-slate-500">{label}</span>
      {typeof compare === 'number' && <DeltaBadge current={count} compare={compare} invert={invert} />}
    </div>
    <div className="flex items-baseline justify-between gap-1">
      <span className="text-2xl font-black text-indigo-950 tabular-nums">{count}</span>
      <span className="text-xs font-extrabold text-violet-700 tabular-nums">
        {pct(count, total)}%
      </span>
    </div>
    <p className="text-[10px] font-bold text-slate-500">Tap for names →</p>
  </button>
);

const TrendBarChart: React.FC<{
  points: { label: string; value: number }[];
  color: string;
}> = ({ points, color }) => {
  const maxVal = Math.max(1, ...points.map((p) => p.value));
  return (
    <div className="w-full overflow-x-auto pb-1">
      <div className="flex items-end gap-2 min-w-max h-36 px-2 pt-4">
        {points.map((pt, i) => {
          const hPct = Math.round((pt.value / maxVal) * 100);
          return (
            <div key={`${pt.label}-${i}`} className="flex flex-col items-center gap-1 min-w-[46px]">
              <span className="text-[10px] font-black text-indigo-950 tabular-nums">{pt.value}</span>
              <div className="w-7 h-20 rounded-t-xl bg-slate-100 flex items-end overflow-hidden border border-purple-200/70">
                <div
                  className="w-full rounded-t-lg transition-all duration-300"
                  style={{ height: `${Math.max(pt.value > 0 ? 6 : 0, hPct)}%`, backgroundColor: color }}
                />
              </div>
              <span className="text-[10px] font-bold text-slate-600 whitespace-nowrap">{pt.label}</span>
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
  const [rankDir, setRankDir] = useState<'structure' | 'top' | 'lower' | 'growth'>('structure');
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const toggleNode = (key: string) => {
    setExpandedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const [monthCache, setMonthCache] = useState<Record<string, Record<string, MemberMonthRecord>>>({});
  const fetchedMonthsRef = useRef<Set<string>>(new Set());
  const [loadingCount, setLoadingCount] = useState(0);

  // Member Names List Popup
  const [modal, setModal] = useState<MemberListModalState | null>(null);
  const [modalTab, setModalTab] = useState<'have' | 'missing'>('have');
  const [modalSearch, setModalSearch] = useState('');

  const openList = (
    title: string,
    haveMembers: Member[],
    allMembers: Member[],
    haveLabel = 'Have',
    missingLabel = 'No',
    initialTab: 'have' | 'missing' = 'have'
  ) => {
    const haveIds = new Set(haveMembers.map((m) => m.id));
    const missingMembers = allMembers.filter((m) => !haveIds.has(m.id));
    setModalTab(initialTab);
    setModalSearch('');
    setModal({ title, haveLabel, missingLabel, haveMembers, missingMembers, initialTab });
  };

  useEffect(() => {
    setBaseMonth(globalMonthKey);
  }, [globalMonthKey]);

  useEffect(() => {
    setSubTab('overview');
  }, [category]);

  const isMonthly = category !== 'elohim' && category !== 'preaching_academy';
  const currentYear = new Date().getFullYear();
  const yearOptions = useMemo(() => {
    const arr: string[] = [];
    for (let y = currentYear - 3; y <= currentYear + 1; y++) arr.push(String(y));
    return arr;
  }, [currentYear]);

  const [baseYear, baseMon] = baseMonth.split('-');
  const [cmpYear, cmpMon] = customCompareMonth.split('-');

  const trendMonthKeys = useMemo(() => {
    if (compareMode === 'weeks' || compareMode === 'prev') return [shiftMonthKey(baseMonth, -1), baseMonth];
    if (compareMode === 'custom') return [customCompareMonth, baseMonth];
    if (compareMode === '3m') return [-2, -1, 0].map((d) => shiftMonthKey(baseMonth, d));
    if (compareMode === '6m') return [-5, -4, -3, -2, -1, 0].map((d) => shiftMonthKey(baseMonth, d));
    return Array.from({ length: 12 }, (_, i) => `${baseYear}-${String(i + 1).padStart(2, '0')}`);
  }, [compareMode, baseMonth, customCompareMonth, baseYear]);

  const compareMonthKey = useMemo(() => {
    if (compareMode === 'custom') return customCompareMonth;
    return shiftMonthKey(baseMonth, -1);
  }, [compareMode, customCompareMonth, baseMonth]);

  // ONLY fetch monthly records when on a monthly category, and never refetch already-fetched months!
  useEffect(() => {
    if (!isMonthly || !careUser || careUser.status === 'inactive') return;
    const needed = Array.from(new Set([...trendMonthKeys, baseMonth, compareMonthKey]));
    const toFetch: string[] = [];

    needed.forEach((mk) => {
      if (mk === globalMonthKey) return;
      if (fetchedMonthsRef.current.has(mk)) return;
      fetchedMonthsRef.current.add(mk);
      const cached = fastCacheSync.getRecords(mk);
      if (Object.keys(cached).length > 0) {
        setMonthCache((prev) => ({ ...prev, [mk]: cached }));
      }
      toFetch.push(mk);
    });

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
  }, [isMonthly, trendMonthKeys, baseMonth, compareMonthKey, globalMonthKey, careUser]);

  const getRecMap = (mk: string): Record<string, MemberMonthRecord> => {
    if (mk === globalMonthKey) return recordsByMember;
    return monthCache[mk] || fastCacheSync.getRecords(mk) || {};
  };

  const scopedMembers = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );
  const totalM = scopedMembers.length;

  const baseSnap = useMemo(
    () => computeSnapshotSets(scopedMembers, getRecMap(baseMonth), baseMonth),
    [scopedMembers, monthCache, recordsByMember, globalMonthKey, baseMonth]
  );
  const cmpSnap = useMemo(
    () => computeSnapshotSets(scopedMembers, getRecMap(compareMonthKey), compareMonthKey),
    [scopedMembers, monthCache, recordsByMember, globalMonthKey, compareMonthKey]
  );
  const trendSnaps = useMemo(
    () =>
      trendMonthKeys.map((mk) => ({
        monthKey: mk,
        label: monthShortLabel(mk),
        snap: computeSnapshotSets(scopedMembers, getRecMap(mk), mk),
      })),
    [trendMonthKeys, scopedMembers, monthCache, recordsByMember, globalMonthKey]
  );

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
      members: entry.members,
      snap: computeSnapshotSets(entry.members, baseRecs, baseMonth),
    }));
  }, [scopedMembers, fullHierarchy, monthCache, recordsByMember, globalMonthKey, baseMonth]);

  // Reason Breakdown (unique members per code)
  const reasonStats = useMemo(() => {
    const baseRecs = getRecMap(baseMonth);
    const nonMap = new Map<string, Member[]>();
    const attMap = new Map<string, Member[]>();
    const nonAll: Member[] = [];
    const attAll: Member[] = [];
    scopedMembers.forEach((m) => {
      const r = baseRecs[m.id];
      if (r?.reasonNonattendance) {
        const key = r.reasonNonattendance.split(':')[0].trim();
        const arr = nonMap.get(key) || [];
        arr.push(m);
        nonMap.set(key, arr);
        nonAll.push(m);
      }
      if (r?.reasonAttendance) {
        const key = r.reasonAttendance.split(':')[0].trim();
        const arr = attMap.get(key) || [];
        arr.push(m);
        attMap.set(key, arr);
        attAll.push(m);
      }
    });
    const toList = (map: Map<string, Member[]>, groups: typeof NON_ATTENDANCE_REASON_GROUPS) =>
      Array.from(map.entries())
        .map(([code, members]) => ({
          code,
          members,
          label: getReasonCodeMeta(code, groups)?.label || code,
        }))
        .sort((a, b) => b.members.length - a.members.length);
    return {
      nonAll,
      attAll,
      nonList: toList(nonMap, NON_ATTENDANCE_REASON_GROUPS),
      attList: toList(attMap, ATTENDANCE_REASON_GROUPS),
    };
  }, [scopedMembers, monthCache, recordsByMember, globalMonthKey, baseMonth]);

  // Academy member-count breakdown (Started/Have vs Not Started/Missing!)
  const computeAcademySets = (
    field: 'elohim' | 'preachingAcademy',
    sections: AcademySectionDef[]
  ) => {
    const anyStarted: Member[] = [];
    const fullyDone: Member[] = [];
    const totalItemSlots = sections.reduce((sum, s) => sum + s.items.length * ACADEMY_SLOT_KEYS.length, 0);

    const sectionRows = sections.map((sec) => {
      const started: Member[] = [];
      const completed: Member[] = [];
      sec.items.forEach(() => {});
      scopedMembers.forEach((m) => {
        const rec = academiesByMember[m.id] as MemberAcademyRecord | undefined;
        const map = rec?.[field] || {};
        let stamps = 0;
        let maxStamps = sec.items.length * ACADEMY_SLOT_KEYS.length;
        sec.items.forEach((item) => {
          const slots = map[item.key];
          if (slots) {
            ACADEMY_SLOT_KEYS.forEach((sk) => {
              if (slots[sk]?.checked) stamps += 1;
            });
          }
        });
        if (stamps > 0) started.push(m);
        if (stamps >= maxStamps && maxStamps > 0) completed.push(m);
      });
      return { id: sec.id, label: sec.label, started, completed };
    });

    const brackets: { label: string; min: number; max: number; members: Member[]; barCls: string }[] = [
      { label: '0% (Not Started)', min: 0, max: 0, members: [], barCls: 'bg-rose-500' },
      { label: '1% – 24%', min: 1, max: 24, members: [], barCls: 'bg-amber-500' },
      { label: '25% – 49%', min: 25, max: 49, members: [], barCls: 'bg-sky-500' },
      { label: '50% – 74%', min: 50, max: 74, members: [], barCls: 'bg-violet-500' },
      { label: '75% – 99%', min: 75, max: 99, members: [], barCls: 'bg-indigo-600' },
      { label: '100% Completed', min: 100, max: 100, members: [], barCls: 'bg-emerald-600' },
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
      if (done > 0) anyStarted.push(m);
      if (done >= totalItemSlots && totalItemSlots > 0) fullyDone.push(m);
      const mp = pct(done, totalItemSlots);
      const b = brackets.find((br) => mp >= br.min && mp <= br.max);
      if (b) b.members.push(m);
    });

    return { anyStarted, fullyDone, sectionRows, brackets };
  };

  const elohimSets = useMemo(
    () => (category === 'elohim' ? computeAcademySets('elohim', ELOHIM_SECTIONS) : null),
    [category, scopedMembers, academiesByMember]
  );
  const paSets = useMemo(
    () => (category === 'preaching_academy' ? computeAcademySets('preachingAcademy', PREACHING_ACADEMY_SECTIONS) : null),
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
        { id: 'overview', label: 'Done / Missing' },
        { id: 'codes', label: 'Code Groups' },
        { id: 'reasons', label: 'Reasons' },
        { id: 'ranking', label: 'Top / Lower Ranking' },
        { id: 'compare', label: 'Compare Trend' },
      ];
    }
    if (category === 'preaching') {
      return [
        { id: 'overview', label: 'Done / Missing' },
        { id: 'codes', label: 'Code Groups' },
        { id: 'mae', label: 'M / A / E' },
        { id: 'ranking', label: 'Top / Lower Ranking' },
        { id: 'compare', label: 'Compare Trend' },
      ];
    }
    if (category === 'elohim' || category === 'preaching_academy') {
      return [
        { id: 'overview', label: 'Sections (Members)' },
        { id: 'brackets', label: 'Progress %' },
        { id: 'ranking', label: 'Top / Lower Ranking' },
      ];
    }
    return [
      { id: 'overview', label: 'Done / Missing' },
      { id: 'ranking', label: 'Top / Lower Ranking' },
      { id: 'compare', label: 'Compare Trend' },
    ];
  }, [category]);

  // Growth / Increase Focus Metrics (Newly Increased, Dropped, Next Milestone Target!)
  const growthFocus = useMemo(() => {
    if (!isMonthly) return null;
    const baseHave =
      category === 'attendance'
        ? baseSnap.att1W
        : category === 'sabbath_school'
        ? baseSnap.ssAny
        : category === 'tithe'
        ? baseSnap.tithers
        : category === 'preaching'
        ? baseSnap.pActive
        : baseSnap.vVisited;
    const cmpHave =
      category === 'attendance'
        ? cmpSnap.att1W
        : category === 'sabbath_school'
        ? cmpSnap.ssAny
        : category === 'tithe'
        ? cmpSnap.tithers
        : category === 'preaching'
        ? cmpSnap.pActive
        : cmpSnap.vVisited;

    const baseIds = new Set(baseHave.map((m) => m.id));
    const cmpIds = new Set(cmpHave.map((m) => m.id));
    const newlyIncreased = baseHave.filter((m) => !cmpIds.has(m.id));
    const dropped = cmpHave.filter((m) => !baseIds.has(m.id));
    const currentPct = pct(baseHave.length, totalM);
    const nextMilestone =
      currentPct < 25 ? 25 : currentPct < 50 ? 50 : currentPct < 75 ? 75 : 100;
    const targetCount = Math.ceil((nextMilestone / 100) * totalM);
    const needed = Math.max(0, targetCount - baseHave.length);
    return {
      baseHave,
      newlyIncreased,
      dropped,
      netDiff: baseHave.length - cmpHave.length,
      currentPct,
      nextMilestone,
      needed,
    };
  }, [isMonthly, category, baseSnap, cmpSnap, totalM]);

  // Nested canonical drill-down tree: Zion -> Age -> Group -> Unit!
  const hierarchyTree = useMemo(() => {
    interface TreeNode {
      key: string;
      label: string;
      orderRank: number;
      members: Member[];
      haveMembers: Member[];
      cmpCount: number;
      growthDelta: number;
      pct: number;
      children: TreeNode[];
    }

    const haveIdSet = new Set<string>();
    const cmpHaveIdSet = new Set<string>();
    if (category === 'attendance') {
      baseSnap.att1W.forEach((x) => haveIdSet.add(x.id));
      cmpSnap.att1W.forEach((x) => cmpHaveIdSet.add(x.id));
    } else if (category === 'sabbath_school') {
      baseSnap.ssAny.forEach((x) => haveIdSet.add(x.id));
      cmpSnap.ssAny.forEach((x) => cmpHaveIdSet.add(x.id));
    } else if (category === 'tithe') {
      baseSnap.tithers.forEach((x) => haveIdSet.add(x.id));
      cmpSnap.tithers.forEach((x) => cmpHaveIdSet.add(x.id));
    } else if (category === 'preaching') {
      baseSnap.pActive.forEach((x) => haveIdSet.add(x.id));
      cmpSnap.pActive.forEach((x) => cmpHaveIdSet.add(x.id));
    } else if (category === 'visit') {
      baseSnap.vVisited.forEach((x) => haveIdSet.add(x.id));
      cmpSnap.vVisited.forEach((x) => cmpHaveIdSet.add(x.id));
    } else {
      const field = category === 'elohim' ? 'elohim' : 'preachingAcademy';
      const sections = category === 'elohim' ? ELOHIM_SECTIONS : PREACHING_ACADEMY_SECTIONS;
      scopedMembers.forEach((m) => {
        const map = academiesByMember[m.id]?.[field] || {};
        for (const sec of sections) {
          for (const item of sec.items) {
            const slots = map[item.key];
            if (slots && ACADEMY_SLOT_KEYS.some((sk) => slots[sk]?.checked)) {
              haveIdSet.add(m.id);
              return;
            }
          }
        }
      });
    }

    const areaOrder = [
      'Nellore', 'Gudur', 'Guduru', 'Buchi', 'Vakadu', 'Ongole',
      'Tirupathi', 'Madanapalle', 'Kandukur', 'Kandukuru', 'Podili',
      'Chinarikatla', 'Sullurupeta', 'Sullutupeta',
    ];
    const getAreaRank = (name: string) => {
      const idx = areaOrder.findIndex((a) => a.toLowerCase() === name.toLowerCase());
      return idx >= 0 ? idx : 999;
    };

    const buildStats = (
      key: string,
      label: string,
      orderRank: number,
      members: Member[],
      children: TreeNode[]
    ): TreeNode => {
      const haveMembers = members.filter((m) => haveIdSet.has(m.id));
      const cmpCount = members.reduce((s, m) => s + (cmpHaveIdSet.has(m.id) ? 1 : 0), 0);
      return {
        key,
        label,
        orderRank,
        members,
        haveMembers,
        cmpCount,
        growthDelta: haveMembers.length - cmpCount,
        pct: pct(haveMembers.length, members.length),
        children,
      };
    };

    const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
      const copy = [...nodes];
      copy.sort((a, b) => {
        if (rankDir === 'structure') {
          if (a.orderRank !== b.orderRank) return a.orderRank - b.orderRank;
          return a.label.localeCompare(b.label, undefined, { numeric: true });
        }
        if (rankDir === 'growth' && a.growthDelta !== b.growthDelta) {
          return b.growthDelta - a.growthDelta;
        }
        if (a.pct !== b.pct) return rankDir === 'lower' ? a.pct - b.pct : b.pct - a.pct;
        if (a.haveMembers.length !== b.haveMembers.length) {
          return rankDir === 'lower'
            ? a.haveMembers.length - b.haveMembers.length
            : b.haveMembers.length - a.haveMembers.length;
        }
        return a.label.localeCompare(b.label, undefined, { numeric: true });
      });
      return copy;
    };

    const zionMap = new Map<
      string,
      {
        label: string;
        members: Member[];
        ages: Map<
          string,
          {
            label: string;
            members: Member[];
            groups: Map<
              string,
              {
                label: string;
                num: number;
                members: Member[];
                units: Map<string, { label: string; num: number; members: Member[] }>;
              }
            >;
          }
        >;
      }
    >();

    scopedMembers.forEach((m) => {
      const f = getMemberHierarchyFields(m, fullHierarchy);
      const zKey = f.area || '—';
      const aKey = f.age || '—';
      const gNumStr = stripPrefixNum(f.group);
      const uNumStr = stripPrefixNum(f.unit);
      const gKey = `G${gNumStr}`;
      const uKey = `U${uNumStr}`;

      let z = zionMap.get(zKey);
      if (!z) {
        z = { label: zKey, members: [], ages: new Map() };
        zionMap.set(zKey, z);
      }
      z.members.push(m);

      let a = z.ages.get(aKey);
      if (!a) {
        a = { label: aKey, members: [], groups: new Map() };
        z.ages.set(aKey, a);
      }
      a.members.push(m);

      let g = a.groups.get(gKey);
      if (!g) {
        g = { label: gKey, num: Number(gNumStr) || 999, members: [], units: new Map() };
        a.groups.set(gKey, g);
      }
      g.members.push(m);

      let u = g.units.get(uKey);
      if (!u) {
        u = { label: uKey, num: Number(uNumStr) || 999, members: [] };
        g.units.set(uKey, u);
      }
      u.members.push(m);
    });

    const zionNodes: TreeNode[] = [];
    const allExpandableKeys: string[] = [];

    zionMap.forEach((z, zKey) => {
      const zNodeKey = `z:${zKey}`;
      allExpandableKeys.push(zNodeKey);
      const ageNodes: TreeNode[] = [];

      z.ages.forEach((a, aKey) => {
        const aNodeKey = `z:${zKey}|a:${aKey}`;
        allExpandableKeys.push(aNodeKey);
        const groupNodes: TreeNode[] = [];

        a.groups.forEach((g, gKey) => {
          const gNodeKey = `z:${zKey}|a:${aKey}|g:${gKey}`;
          allExpandableKeys.push(gNodeKey);
          const unitNodes: TreeNode[] = [];

          g.units.forEach((u, uKey) => {
            unitNodes.push(
              buildStats(`${gNodeKey}|u:${uKey}`, u.label, u.num, u.members, [])
            );
          });

          groupNodes.push(
            buildStats(gNodeKey, g.label, g.num, g.members, sortNodes(unitNodes))
          );
        });

        ageNodes.push(
          buildStats(
            aNodeKey,
            a.label,
            getAgeOrderIndex({ name: a.label }),
            a.members,
            sortNodes(groupNodes)
          )
        );
      });

      zionNodes.push(
        buildStats(zNodeKey, z.label, getAreaRank(z.label), z.members, sortNodes(ageNodes))
      );
    });

    return { roots: sortNodes(zionNodes), allExpandableKeys };
  }, [scopedMembers, fullHierarchy, category, baseSnap, cmpSnap, academiesByMember, rankDir]);

  const rankingLabels = useMemo(() => {
    if (category === 'attendance') return { have: '1W+', miss: '0W', bar: 'bg-violet-600' };
    if (category === 'sabbath_school') return { have: '1W+', miss: '0W', bar: 'bg-emerald-600' };
    if (category === 'tithe') return { have: 'Tithers', miss: 'Non-Tithers', bar: 'bg-amber-500' };
    if (category === 'preaching') return { have: 'Active', miss: '0d', bar: 'bg-sky-600' };
    if (category === 'elohim') return { have: 'Started', miss: '0%', bar: 'bg-indigo-600' };
    if (category === 'preaching_academy') return { have: 'Started', miss: '0%', bar: 'bg-teal-600' };
    return { have: 'Visited', miss: '0', bar: 'bg-pink-600' };
  }, [category]);

  const compareLabel = `${monthShortLabel(compareMonthKey)} → ${monthShortLabel(baseMonth)}`;

  // Week-by-week (W1..W5) comparison across Base Month vs Compare Month for ALL monthly categories!
  const weeklyCompareRows = useMemo(() => {
    if (!isMonthly) return [];
    const baseWeeks = getMonthWeeks(baseMonth);
    const baseDays = getDaysInMonth(baseMonth);
    const cmpWeeks = getMonthWeeks(compareMonthKey);
    const cmpDays = getDaysInMonth(compareMonthKey);
    const baseRecs = getRecMap(baseMonth);
    const cmpRecs = getRecMap(compareMonthKey);

    const weekDayNumbers = (rangeLabel: string, maxDay: number): number[] => {
      const m = rangeLabel.match(/(\d+)[–-](\d+)/);
      if (!m) return [];
      const start = Math.max(1, Number(m[1]));
      const end = Math.min(maxDay, Number(m[2]));
      const days: number[] = [];
      for (let d = start; d <= end; d++) days.push(d);
      return days;
    };

    const getHaveMembersForWeek = (
      recMap: Record<string, MemberMonthRecord>,
      weeksList: ReturnType<typeof getMonthWeeks>,
      maxDays: number,
      idx: number
    ): Member[] => {
      const w = weeksList[idx];
      if (!w) return [];
      const pDays = category === 'preaching' ? weekDayNumbers(w.rangeLabel, maxDays) : [];
      const have: Member[] = [];
      for (const m of scopedMembers) {
        const rec = recMap[m.id];
        if (!rec) continue;
        if (category === 'attendance') {
          const st = computeMemberStats(rec, weeksList, maxDays);
          if ((st.weeklyAttendanceCounts[idx] ?? 0) >= 1) have.push(m);
        } else if (category === 'sabbath_school') {
          if (w.saturdayDate && rec.sabbathSchool?.[w.weekKey]) have.push(m);
        } else if (category === 'tithe') {
          if (rec.tithe?.[w.weekKey]) have.push(m);
        } else if (category === 'preaching') {
          const active = pDays.some((d) => {
            const entry = rec.preaching?.[String(d)];
            return (
              entry &&
              (isPreachingPresent(entry.M) ||
                isPreachingPresent(entry.A) ||
                isPreachingPresent(entry.E))
            );
          });
          if (active) have.push(m);
        } else if (category === 'visit') {
          const v = rec.visits?.[w.weekKey];
          if (v && (v.visitor1?.trim() || v.visitor2?.trim() || v.visitor3?.trim() || v.subject?.trim() || v.unityVisit)) {
            have.push(m);
          }
        }
      }
      return have;
    };

    return baseWeeks.map((bw, idx) => {
      const have = getHaveMembersForWeek(baseRecs, baseWeeks, baseDays, idx);
      const cmpHave = getHaveMembersForWeek(cmpRecs, cmpWeeks, cmpDays, idx);
      return {
        weekKey: bw.weekKey,
        label: bw.label,
        shortLabel: bw.shortLabel,
        rangeLabel: bw.rangeLabel,
        have,
        cmpHaveCount: cmpHave.length,
      };
    });
  }, [isMonthly, baseMonth, compareMonthKey, scopedMembers, monthCache, recordsByMember, globalMonthKey, category]);

  const modalFilteredMembers = useMemo(() => {
    if (!modal) return [];
    const list = modalTab === 'have' ? modal.haveMembers : modal.missingMembers;
    const q = modalSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((m) => {
      const hay = `${m.name} ${formatLifeNumber(m.lifeNumber, careUser, m.id)} ${m.phone || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [modal, modalTab, modalSearch]);

  return (
    <div className="space-y-3">
      {/* Header + 7-Item Category Strip */}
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
                Members Have vs Missing · Names List · Year + Month Compare ({totalM} members)
              </p>
            </div>
          </div>
          {isMonthly && loadingCount > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 border border-amber-400 text-amber-900 text-[10px] font-extrabold">
              <span className="w-2.5 h-2.5 rounded-full border-2 border-amber-600 border-t-transparent animate-spin" />
              Loading months...
            </span>
          )}
        </div>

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
                  { id: 'weeks', label: 'Weeks' },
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

      {/* GROWTH / INCREASE FOCUS SPOTLIGHT */}
      {isMonthly && growthFocus && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() =>
              openList(
                `Newly Increased (${compareLabel})`,
                growthFocus.newlyIncreased,
                scopedMembers,
                'Newly Increased',
                'Others',
                'have'
              )
            }
            className="care-card rounded-2xl p-3 border-l-4 border-l-emerald-600 text-left cursor-pointer hover:ring-2 hover:ring-emerald-400"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-extrabold uppercase text-emerald-800">
                ↑ Newly Increased
              </span>
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-500 text-emerald-900 text-[10px] font-black tabular-nums">
                Net {growthFocus.netDiff >= 0 ? `+${growthFocus.netDiff}` : growthFocus.netDiff}
              </span>
            </div>
            <p className="text-xl font-black text-emerald-700 tabular-nums mt-0.5">
              +{growthFocus.newlyIncreased.length} members
            </p>
            <p className="text-[10px] font-bold text-slate-500">Tap to view names →</p>
          </button>

          <button
            type="button"
            onClick={() =>
              openList(
                `Dropped (${compareLabel}) · Follow-up Care`,
                growthFocus.dropped,
                scopedMembers,
                'Dropped',
                'Others',
                'have'
              )
            }
            className="care-card rounded-2xl p-3 border-l-4 border-l-rose-600 text-left cursor-pointer hover:ring-2 hover:ring-rose-400"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-extrabold uppercase text-rose-800">
                ↓ Dropped (Care Focus)
              </span>
              <span className="text-[10px] font-extrabold text-rose-700">Win Back</span>
            </div>
            <p className="text-xl font-black text-rose-700 tabular-nums mt-0.5">
              {growthFocus.dropped.length} members
            </p>
            <p className="text-[10px] font-bold text-slate-500">Tap for follow-up list →</p>
          </button>

          <button
            type="button"
            onClick={() =>
              openList(
                `Next Goal: ${growthFocus.nextMilestone}%`,
                growthFocus.baseHave,
                scopedMembers,
                rankingLabels.have,
                'Need to Grow',
                'missing'
              )
            }
            className="care-card rounded-2xl p-3 border-l-4 border-l-amber-500 text-left cursor-pointer hover:ring-2 hover:ring-amber-400"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-extrabold uppercase text-amber-800">
                Next Target: {growthFocus.nextMilestone}%
              </span>
              <span className="text-[10px] font-black text-violet-700 tabular-nums">
                Now {growthFocus.currentPct}%
              </span>
            </div>
            <p className="text-xl font-black text-indigo-950 tabular-nums mt-0.5">
              +{growthFocus.needed} needed
            </p>
            <p className="text-[10px] font-bold text-slate-500">Tap to care &amp; increase →</p>
          </button>
        </div>
      )}

      {/* WEEKS COMPARISON PANEL (W1..W5 vs Compare Month same week!) */}
      {isMonthly && compareMode === 'weeks' && (
        <div className="care-card rounded-3xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black">
              Week-by-Week Comparison ({monthShortLabel(compareMonthKey)} → {monthShortLabel(baseMonth)})
            </h3>
            <span className="text-[10px] font-extrabold text-slate-500">
              Tap any Have / No pill for member names list
            </span>
          </div>

          <TrendBarChart
            points={weeklyCompareRows.map((w) => ({ label: w.shortLabel, value: w.have.length }))}
            color="#6d28d9"
          />

          <div className="space-y-2">
            {weeklyCompareRows.map((w) => (
              <MemberPairRow
                key={w.weekKey}
                label={`${w.label} (${w.rangeLabel})`}
                sublabel={`Compare month same week: ${w.cmpHaveCount} (${pct(w.cmpHaveCount, totalM)}%)`}
                haveCount={w.have.length}
                total={totalM}
                compareHave={w.cmpHaveCount}
                barCls={rankingLabels.bar}
                haveLabel={rankingLabels.have}
                missingLabel={rankingLabels.miss}
                onClickHave={() =>
                  openList(
                    `${w.label} · ${monthShortLabel(baseMonth)}`,
                    w.have,
                    scopedMembers,
                    rankingLabels.have,
                    rankingLabels.miss,
                    'have'
                  )
                }
                onClickMissing={() =>
                  openList(
                    `${w.label} · ${monthShortLabel(baseMonth)}`,
                    w.have,
                    scopedMembers,
                    rankingLabels.have,
                    rankingLabels.miss,
                    'missing'
                  )
                }
              />
            ))}
          </div>
        </div>
      )}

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
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <KpiCard label="1W+ Attended" count={baseSnap.att1W.length} total={totalM} compare={cmpSnap.att1W.length} borderCls="border-l-emerald-500" onClick={() => openList('Attendance · 1W+ Attended', baseSnap.att1W, scopedMembers, '1W+ Have', '0W No', 'have')} />
            <KpiCard label="4W+ Faithful" count={baseSnap.att4W.length} total={totalM} compare={cmpSnap.att4W.length} borderCls="border-l-violet-600" onClick={() => openList('Attendance · 4W+ Faithful', baseSnap.att4W, scopedMembers, '4W+ Have', 'Below 4W', 'have')} />
            <KpiCard label="1–3W Partial" count={baseSnap.att1_3W.length} total={totalM} compare={cmpSnap.att1_3W.length} borderCls="border-l-sky-500" onClick={() => openList('Attendance · 1–3W Partial', baseSnap.att1_3W, scopedMembers, '1–3W', 'Others', 'have')} />
            <KpiCard label="0W Absent" count={baseSnap.att0W.length} total={totalM} compare={cmpSnap.att0W.length} invert borderCls="border-l-rose-500" onClick={() => openList('Attendance · 0W Absent', baseSnap.att1W, scopedMembers, 'Attended', '0W Absent', 'missing')} />
          </div>

          {subTab === 'overview' && (
            <div className="care-card rounded-3xl p-4 space-y-2.5">
              <h3 className="text-sm font-black">Attendance · Have vs Not Done ({monthShortLabel(baseMonth)})</h3>
              <MemberPairRow label="1W+ (Attended ≥ 1)" haveCount={baseSnap.att1W.length} total={totalM} compareHave={cmpSnap.att1W.length} barCls="bg-emerald-500" haveLabel="Attended" missingLabel="0W" onClickHave={() => openList('Attendance · 1W+', baseSnap.att1W, scopedMembers, 'Attended', '0W Absent', 'have')} onClickMissing={() => openList('Attendance · 1W+', baseSnap.att1W, scopedMembers, 'Attended', '0W Absent', 'missing')} />
              <MemberPairRow label="4W+ (Attended ≥ 4)" haveCount={baseSnap.att4W.length} total={totalM} compareHave={cmpSnap.att4W.length} barCls="bg-violet-600" haveLabel="4W+" missingLabel="Not 4W+" onClickHave={() => openList('Attendance · 4W+', baseSnap.att4W, scopedMembers, '4W+', 'Not 4W+', 'have')} onClickMissing={() => openList('Attendance · 4W+', baseSnap.att4W, scopedMembers, '4W+', 'Not 4W+', 'missing')} />
            </div>
          )}

          {subTab === 'codes' && (
            <div className="care-card rounded-3xl p-4 space-y-2.5">
              <h3 className="text-sm font-black">Code Groups (Unique Members Have vs No)</h3>
              <MemberPairRow label="Full Attendance (1)" haveCount={baseSnap.attFull.length} total={totalM} compareHave={cmpSnap.attFull.length} barCls="bg-emerald-600" onClickHave={() => openList('Full Attendance (1)', baseSnap.attFull, scopedMembers, 'Have', 'No', 'have')} onClickMissing={() => openList('Full Attendance (1)', baseSnap.attFull, scopedMembers, 'Have', 'No', 'missing')} />
              <MemberPairRow label="Partial / Late (121–127)" haveCount={baseSnap.attPartial.length} total={totalM} compareHave={cmpSnap.attPartial.length} barCls="bg-amber-500" onClickHave={() => openList('Partial Attendance (Late)', baseSnap.attPartial, scopedMembers, 'Late', 'No Late', 'have')} onClickMissing={() => openList('Partial Attendance (Late)', baseSnap.attPartial, scopedMembers, 'Late', 'No Late', 'missing')} />
              <MemberPairRow label="Another Church (3, 32)" haveCount={baseSnap.attOther.length} total={totalM} barCls="bg-sky-600" onClickHave={() => openList('Another Church', baseSnap.attOther, scopedMembers, 'Have', 'No', 'have')} onClickMissing={() => openList('Another Church', baseSnap.attOther, scopedMembers, 'Have', 'No', 'missing')} />
              <MemberPairRow label="Individual Worship (211+)" haveCount={baseSnap.attIndividual.length} total={totalM} barCls="bg-violet-600" onClickHave={() => openList('Individual Worship', baseSnap.attIndividual, scopedMembers, 'Have', 'No', 'have')} onClickMissing={() => openList('Individual Worship', baseSnap.attIndividual, scopedMembers, 'Have', 'No', 'missing')} />
            </div>
          )}

          {subTab === 'reasons' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="care-card rounded-3xl p-4 space-y-2">
                <h3 className="text-sm font-black">Reason for Nonattendance</h3>
                <MemberPairRow label="Members WITH Nonattendance Reason" haveCount={reasonStats.nonAll.length} total={baseSnap.att0W.length || totalM} barCls="bg-rose-500" haveLabel="Recorded" missingLabel="Missing" onClickHave={() => openList('Nonattendance Reason', reasonStats.nonAll, baseSnap.att0W.length ? baseSnap.att0W : scopedMembers, 'Recorded', 'Not Recorded', 'have')} onClickMissing={() => openList('Nonattendance Reason', reasonStats.nonAll, baseSnap.att0W.length ? baseSnap.att0W : scopedMembers, 'Recorded', 'Not Recorded', 'missing')} />
                {reasonStats.nonList.map((r) => (
                  <button key={r.code} type="button" onClick={() => openList(`${r.code} · ${r.label}`, r.members, scopedMembers, 'Have', 'Others', 'have')} className="w-full px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 flex items-center justify-between text-xs font-extrabold cursor-pointer">
                    <span className="truncate text-left">{r.code} · {r.label}</span>
                    <span className="text-rose-800 tabular-nums shrink-0 ml-2">{r.members.length} members</span>
                  </button>
                ))}
              </div>
              <div className="care-card rounded-3xl p-4 space-y-2">
                <h3 className="text-sm font-black">Reason for Attendance</h3>
                <MemberPairRow label="Members WITH Attendance Reason" haveCount={reasonStats.attAll.length} total={totalM} barCls="bg-emerald-500" haveLabel="Recorded" missingLabel="No" onClickHave={() => openList('Attendance Return Reason', reasonStats.attAll, scopedMembers, 'Recorded', 'Not Recorded', 'have')} onClickMissing={() => openList('Attendance Return Reason', reasonStats.attAll, scopedMembers, 'Recorded', 'Not Recorded', 'missing')} />
                {reasonStats.attList.map((r) => (
                  <button key={r.code} type="button" onClick={() => openList(`${r.code} · ${r.label}`, r.members, scopedMembers, 'Have', 'Others', 'have')} className="w-full px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 flex items-center justify-between text-xs font-extrabold cursor-pointer">
                    <span className="truncate text-left">{r.code} · {r.label}</span>
                    <span className="text-emerald-800 tabular-nums shrink-0 ml-2">{r.members.length} members</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {subTab === 'units' && (
            <div className="care-card rounded-3xl p-4 space-y-2">
              <h3 className="text-sm font-black">By Unit · Attended vs 0W</h3>
              {[...unitRows]
                .sort((a, b) => pct(b.snap.att1W.length, b.members.length) - pct(a.snap.att1W.length, a.members.length))
                .map((u) => (
                  <MemberPairRow key={u.unitId} label={u.label} sublabel={`${u.members.length} members · 4W+: ${u.snap.att4W.length}`} haveCount={u.snap.att1W.length} total={u.members.length} barCls="bg-violet-600" haveLabel="1W+" missingLabel="0W" onClickHave={() => openList(u.label, u.snap.att1W, u.members, '1W+ Attended', '0W Absent', 'have')} onClickMissing={() => openList(u.label, u.snap.att1W, u.members, '1W+ Attended', '0W Absent', 'missing')} />
                ))}
            </div>
          )}

          {subTab === 'compare' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">1W+ Members Trend</h3>
              <TrendBarChart points={trendSnaps.map((t) => ({ label: t.label, value: t.snap.att1W.length }))} color="#7c3aed" />
              <StickyTableScroll>
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-indigo-950 text-amber-50">
                      <th className="px-3 py-2 text-left font-extrabold">Month</th>
                      <th className="px-3 py-2 text-center font-extrabold">1W+ Have</th>
                      <th className="px-3 py-2 text-center font-extrabold">4W+</th>
                      <th className="px-3 py-2 text-center font-extrabold">0W No</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trendSnaps.map((t) => (
                      <tr key={t.monthKey} className="border-b border-purple-100">
                        <td className="px-3 py-2 font-extrabold text-indigo-950 whitespace-nowrap">{t.label}</td>
                        <td className="px-3 py-2 text-center font-bold text-emerald-700">{t.snap.att1W.length} ({pct(t.snap.att1W.length, totalM)}%)</td>
                        <td className="px-3 py-2 text-center font-bold text-violet-700">{t.snap.att4W.length} ({pct(t.snap.att4W.length, totalM)}%)</td>
                        <td className="px-3 py-2 text-center font-bold text-rose-700">{t.snap.att0W.length} ({pct(t.snap.att0W.length, totalM)}%)</td>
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
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            <KpiCard label="0W No" count={baseSnap.ss0.length} total={totalM} compare={cmpSnap.ss0.length} invert borderCls="border-l-rose-500" onClick={() => openList('Sabbath School · 0W', baseSnap.ssAny, scopedMembers, '1W+ Have', '0W No', 'missing')} />
            <KpiCard label="1W" count={baseSnap.ss1.length} total={totalM} compare={cmpSnap.ss1.length} borderCls="border-l-amber-500" onClick={() => openList('Sabbath School · 1W', baseSnap.ss1, scopedMembers, '1W', 'Others', 'have')} />
            <KpiCard label="2W" count={baseSnap.ss2.length} total={totalM} compare={cmpSnap.ss2.length} borderCls="border-l-sky-500" onClick={() => openList('Sabbath School · 2W', baseSnap.ss2, scopedMembers, '2W', 'Others', 'have')} />
            <KpiCard label="3W" count={baseSnap.ss3.length} total={totalM} compare={cmpSnap.ss3.length} borderCls="border-l-violet-500" onClick={() => openList('Sabbath School · 3W', baseSnap.ss3, scopedMembers, '3W', 'Others', 'have')} />
            <KpiCard label="4W+" count={baseSnap.ss4p.length} total={totalM} compare={cmpSnap.ss4p.length} borderCls="border-l-emerald-500" onClick={() => openList('Sabbath School · 4W+', baseSnap.ss4p, scopedMembers, '4W+', 'Below 4W', 'have')} />
          </div>

          {subTab === 'overview' && (
            <div className="care-card rounded-3xl p-4 space-y-2">
              <h3 className="text-sm font-black">Sabbath School · Have vs No</h3>
              <MemberPairRow label="Attended (1W+)" haveCount={baseSnap.ssAny.length} total={totalM} compareHave={cmpSnap.ssAny.length} barCls="bg-emerald-600" haveLabel="1W+" missingLabel="0W" onClickHave={() => openList('Sabbath School · 1W+', baseSnap.ssAny, scopedMembers, '1W+ Attended', '0W No', 'have')} onClickMissing={() => openList('Sabbath School · 1W+', baseSnap.ssAny, scopedMembers, '1W+ Attended', '0W No', 'missing')} />
              <MemberPairRow label="4W+ Complete" haveCount={baseSnap.ss4p.length} total={totalM} compareHave={cmpSnap.ss4p.length} barCls="bg-teal-600" haveLabel="4W+" missingLabel="Below 4W" onClickHave={() => openList('Sabbath School · 4W+', baseSnap.ss4p, scopedMembers, '4W+', 'Below 4W', 'have')} onClickMissing={() => openList('Sabbath School · 4W+', baseSnap.ss4p, scopedMembers, '4W+', 'Below 4W', 'missing')} />
            </div>
          )}

          {subTab === 'units' && (
            <div className="care-card rounded-3xl p-4 space-y-2">
              <h3 className="text-sm font-black">By Unit · Sabbath School</h3>
              {unitRows.map((u) => (
                <MemberPairRow key={u.unitId} label={u.label} haveCount={u.snap.ssAny.length} total={u.members.length} barCls="bg-emerald-600" haveLabel="1W+" missingLabel="0W" onClickHave={() => openList(u.label, u.snap.ssAny, u.members, '1W+', '0W', 'have')} onClickMissing={() => openList(u.label, u.snap.ssAny, u.members, '1W+', '0W', 'missing')} />
              ))}
            </div>
          )}

          {subTab === 'compare' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Sabbath School 1W+ Members Trend</h3>
              <TrendBarChart points={trendSnaps.map((t) => ({ label: t.label, value: t.snap.ssAny.length }))} color="#059669" />
            </div>
          )}
        </div>
      )}

      {/* ===================== TITHE ===================== */}
      {category === 'tithe' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <KpiCard label="Tithers (Have)" count={baseSnap.tithers.length} total={totalM} compare={cmpSnap.tithers.length} borderCls="border-l-emerald-500" onClick={() => openList('Tithe · Tithers', baseSnap.tithers, scopedMembers, 'Tithers', 'Non-Tithers', 'have')} />
            <KpiCard label="Non-Tithers (No)" count={baseSnap.nonTithers.length} total={totalM} compare={cmpSnap.nonTithers.length} invert borderCls="border-l-rose-500" onClick={() => openList('Tithe · Non-Tithers', baseSnap.tithers, scopedMembers, 'Tithers', 'Non-Tithers', 'missing')} />
          </div>

          {subTab === 'overview' && (
            <div className="care-card rounded-3xl p-4">
              <MemberPairRow label="Tithe Status" haveCount={baseSnap.tithers.length} total={totalM} compareHave={cmpSnap.tithers.length} barCls="bg-amber-500" haveLabel="Tithers" missingLabel="Non-Tithers" onClickHave={() => openList('Tithe', baseSnap.tithers, scopedMembers, 'Tithers', 'Non-Tithers', 'have')} onClickMissing={() => openList('Tithe', baseSnap.tithers, scopedMembers, 'Tithers', 'Non-Tithers', 'missing')} />
            </div>
          )}

          {subTab === 'units' && (
            <div className="care-card rounded-3xl p-4 space-y-2">
              {unitRows.map((u) => (
                <MemberPairRow key={u.unitId} label={u.label} haveCount={u.snap.tithers.length} total={u.members.length} barCls="bg-amber-500" haveLabel="Tithers" missingLabel="Non-Tithers" onClickHave={() => openList(u.label, u.snap.tithers, u.members, 'Tithers', 'Non-Tithers', 'have')} onClickMissing={() => openList(u.label, u.snap.tithers, u.members, 'Tithers', 'Non-Tithers', 'missing')} />
              ))}
            </div>
          )}

          {subTab === 'compare' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Tithers Trend</h3>
              <TrendBarChart points={trendSnaps.map((t) => ({ label: t.label, value: t.snap.tithers.length }))} color="#d97706" />
            </div>
          )}
        </div>
      )}

      {/* ===================== PREACHING ===================== */}
      {category === 'preaching' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
            <KpiCard label="Active (1+d)" count={baseSnap.pActive.length} total={totalM} compare={cmpSnap.pActive.length} borderCls="border-l-sky-500" onClick={() => openList('Preaching · Active', baseSnap.pActive, scopedMembers, 'Active', '0 Days', 'have')} />
            <KpiCard label="0 Days (No)" count={baseSnap.p0.length} total={totalM} compare={cmpSnap.p0.length} invert borderCls="border-l-rose-500" onClick={() => openList('Preaching · 0 Days', baseSnap.pActive, scopedMembers, 'Active', '0 Days', 'missing')} />
            <KpiCard label="1~4 Days" count={baseSnap.p1_4.length} total={totalM} borderCls="border-l-amber-500" onClick={() => openList('Preaching · 1~4 Days', baseSnap.p1_4, scopedMembers, '1~4d', 'Others', 'have')} />
            <KpiCard label="5~8 Days" count={baseSnap.p5_8.length} total={totalM} borderCls="border-l-violet-500" onClick={() => openList('Preaching · 5~8 Days', baseSnap.p5_8, scopedMembers, '5~8d', 'Others', 'have')} />
            <KpiCard label="9+ Days" count={baseSnap.p9_12.length + baseSnap.p12p.length} total={totalM} borderCls="border-l-emerald-500" onClick={() => openList('Preaching · 9+ Days', [...baseSnap.p9_12, ...baseSnap.p12p], scopedMembers, '9+d', 'Others', 'have')} />
          </div>

          {subTab === 'overview' && (
            <div className="care-card rounded-3xl p-4 space-y-2">
              <MemberPairRow label="Preaching Active (≥ 1 Day)" haveCount={baseSnap.pActive.length} total={totalM} compareHave={cmpSnap.pActive.length} barCls="bg-sky-600" haveLabel="Active" missingLabel="0 Days" onClickHave={() => openList('Preaching Active', baseSnap.pActive, scopedMembers, 'Active', '0 Days', 'have')} onClickMissing={() => openList('Preaching Active', baseSnap.pActive, scopedMembers, 'Active', '0 Days', 'missing')} />
            </div>
          )}

          {subTab === 'codes' && (
            <div className="care-card rounded-3xl p-4 space-y-2">
              <MemberPairRow label="Preaching Codes" haveCount={baseSnap.pGrpPreaching.length} total={totalM} barCls="bg-sky-600" onClickHave={() => openList('Preaching Group', baseSnap.pGrpPreaching, scopedMembers, 'Have', 'No', 'have')} onClickMissing={() => openList('Preaching Group', baseSnap.pGrpPreaching, scopedMembers, 'Have', 'No', 'missing')} />
              <MemberPairRow label="Education / Management" haveCount={baseSnap.pGrpEducation.length} total={totalM} barCls="bg-emerald-600" onClickHave={() => openList('Education / Management', baseSnap.pGrpEducation, scopedMembers, 'Have', 'No', 'have')} onClickMissing={() => openList('Education / Management', baseSnap.pGrpEducation, scopedMembers, 'Have', 'No', 'missing')} />
              <MemberPairRow label="Worship Codes" haveCount={baseSnap.pGrpWorship.length} total={totalM} barCls="bg-violet-600" onClickHave={() => openList('Worship Codes', baseSnap.pGrpWorship, scopedMembers, 'Have', 'No', 'have')} onClickMissing={() => openList('Worship Codes', baseSnap.pGrpWorship, scopedMembers, 'Have', 'No', 'missing')} />
              <MemberPairRow label="Admin Codes" haveCount={baseSnap.pGrpAdmin.length} total={totalM} barCls="bg-amber-500" onClickHave={() => openList('Admin Codes', baseSnap.pGrpAdmin, scopedMembers, 'Have', 'No', 'have')} onClickMissing={() => openList('Admin Codes', baseSnap.pGrpAdmin, scopedMembers, 'Have', 'No', 'missing')} />
              <MemberPairRow label="Temple Codes" haveCount={baseSnap.pGrpTemple.length} total={totalM} barCls="bg-pink-600" onClickHave={() => openList('Temple Codes', baseSnap.pGrpTemple, scopedMembers, 'Have', 'No', 'have')} onClickMissing={() => openList('Temple Codes', baseSnap.pGrpTemple, scopedMembers, 'Have', 'No', 'missing')} />
            </div>
          )}

          {subTab === 'mae' && (
            <div className="care-card rounded-3xl p-4 space-y-2">
              <MemberPairRow label="Morning (M)" haveCount={baseSnap.pM.length} total={totalM} barCls="bg-sky-500" onClickHave={() => openList('Morning Preaching', baseSnap.pM, scopedMembers, 'Have', 'No', 'have')} onClickMissing={() => openList('Morning Preaching', baseSnap.pM, scopedMembers, 'Have', 'No', 'missing')} />
              <MemberPairRow label="Afternoon (A)" haveCount={baseSnap.pA.length} total={totalM} barCls="bg-amber-500" onClickHave={() => openList('Afternoon Preaching', baseSnap.pA, scopedMembers, 'Have', 'No', 'have')} onClickMissing={() => openList('Afternoon Preaching', baseSnap.pA, scopedMembers, 'Have', 'No', 'missing')} />
              <MemberPairRow label="Evening (E)" haveCount={baseSnap.pE.length} total={totalM} barCls="bg-violet-600" onClickHave={() => openList('Evening Preaching', baseSnap.pE, scopedMembers, 'Have', 'No', 'have')} onClickMissing={() => openList('Evening Preaching', baseSnap.pE, scopedMembers, 'Have', 'No', 'missing')} />
            </div>
          )}

          {subTab === 'units' && (
            <div className="care-card rounded-3xl p-4 space-y-2">
              {unitRows.map((u) => (
                <MemberPairRow key={u.unitId} label={u.label} haveCount={u.snap.pActive.length} total={u.members.length} barCls="bg-sky-600" haveLabel="Active" missingLabel="0d" onClickHave={() => openList(u.label, u.snap.pActive, u.members, 'Active', '0 Days', 'have')} onClickMissing={() => openList(u.label, u.snap.pActive, u.members, 'Active', '0 Days', 'missing')} />
              ))}
            </div>
          )}

          {subTab === 'compare' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Preaching Active Members Trend</h3>
              <TrendBarChart points={trendSnaps.map((t) => ({ label: t.label, value: t.snap.pActive.length }))} color="#0284c7" />
            </div>
          )}
        </div>
      )}

      {/* ===================== ELOHIM & PREACHING ACADEMIES ===================== */}
      {(category === 'elohim' || category === 'preaching_academy') && (() => {
        const sets = category === 'elohim' ? elohimSets : paSets;
        if (!sets) return null;
        const barColor = category === 'elohim' ? 'bg-indigo-600' : 'bg-teal-600';
        const sections = category === 'elohim' ? ELOHIM_SECTIONS : PREACHING_ACADEMY_SECTIONS;
        const field = category === 'elohim' ? 'elohim' : 'preachingAcademy';
        return (
          <div className="space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5">
              <KpiCard label="Started (Have)" count={sets.anyStarted.length} total={totalM} borderCls="border-l-emerald-500" onClick={() => openList('Academy · Started', sets.anyStarted, scopedMembers, 'Started', '0% Not Started', 'have')} />
              <KpiCard label="Not Started (0%)" count={Math.max(0, totalM - sets.anyStarted.length)} total={totalM} invert borderCls="border-l-rose-500" onClick={() => openList('Academy · Not Started', sets.anyStarted, scopedMembers, 'Started', '0% Not Started', 'missing')} />
              <KpiCard label="100% Completed" count={sets.fullyDone.length} total={totalM} borderCls="border-l-violet-600" onClick={() => openList('Academy · 100% Completed', sets.fullyDone, scopedMembers, 'Completed', 'Not Complete', 'have')} />
            </div>

            {subTab === 'overview' && (
              <div className="care-card rounded-3xl p-4 space-y-2">
                <h3 className="text-sm font-black">
                  {category === 'elohim' ? 'Elohim Academy' : 'Preaching Academy'} · Members Have vs No
                </h3>
                {sets.sectionRows.map((sec) => (
                  <MemberPairRow
                    key={sec.id}
                    label={sec.label}
                    sublabel={`Fully Completed: ${sec.completed.length} members`}
                    haveCount={sec.started.length}
                    total={totalM}
                    barCls={barColor}
                    haveLabel="Have"
                    missingLabel="No"
                    onClickHave={() => openList(sec.label, sec.started, scopedMembers, 'Started / Have', 'Not Started / No', 'have')}
                    onClickMissing={() => openList(sec.label, sec.started, scopedMembers, 'Started / Have', 'Not Started / No', 'missing')}
                  />
                ))}
              </div>
            )}

            {subTab === 'brackets' && (
              <div className="care-card rounded-3xl p-4 space-y-2">
                {sets.brackets.map((b) => (
                  <MemberPairRow
                    key={b.label}
                    label={b.label}
                    haveCount={b.members.length}
                    total={totalM}
                    barCls={b.barCls}
                    haveLabel="Members"
                    missingLabel="Others"
                    onClickHave={() => openList(b.label, b.members, scopedMembers, 'In Bracket', 'Others', 'have')}
                    onClickMissing={() => openList(b.label, b.members, scopedMembers, 'In Bracket', 'Others', 'missing')}
                  />
                ))}
              </div>
            )}

            {subTab === 'units' && (
              <div className="care-card rounded-3xl p-4 space-y-2">
                {unitRows.map((u) => {
                  const started: Member[] = [];
                  u.members.forEach((m) => {
                    const map = academiesByMember[m.id]?.[field] || {};
                    let hasAny = false;
                    for (const sec of sections) {
                      for (const item of sec.items) {
                        const slots = map[item.key];
                        if (slots && ACADEMY_SLOT_KEYS.some((sk) => slots[sk]?.checked)) {
                          hasAny = true;
                          break;
                        }
                      }
                      if (hasAny) break;
                    }
                    if (hasAny) started.push(m);
                  });
                  return (
                    <MemberPairRow
                      key={u.unitId}
                      label={u.label}
                      haveCount={started.length}
                      total={u.members.length}
                      barCls={barColor}
                      haveLabel="Started"
                      missingLabel="0%"
                      onClickHave={() => openList(u.label, started, u.members, 'Started', 'Not Started', 'have')}
                      onClickMissing={() => openList(u.label, started, u.members, 'Started', 'Not Started', 'missing')}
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
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5">
            <KpiCard label="Visited (Have)" count={baseSnap.vVisited.length} total={totalM} compare={cmpSnap.vVisited.length} borderCls="border-l-emerald-500" onClick={() => openList('Visit · Visited', baseSnap.vVisited, scopedMembers, 'Visited', 'Not Visited', 'have')} />
            <KpiCard label="Not Visited (0)" count={baseSnap.v0.length} total={totalM} compare={cmpSnap.v0.length} invert borderCls="border-l-rose-500" onClick={() => openList('Visit · Not Visited', baseSnap.vVisited, scopedMembers, 'Visited', 'Not Visited', 'missing')} />
            <KpiCard label="Unity Visited" count={baseSnap.vUnity.length} total={totalM} compare={cmpSnap.vUnity.length} borderCls="border-l-violet-600" onClick={() => openList('Visit · Unity Visited', baseSnap.vUnity, scopedMembers, 'Unity Visit', 'No Unity', 'have')} />
          </div>

          {subTab === 'overview' && (
            <div className="care-card rounded-3xl p-4 space-y-2">
              <MemberPairRow label="Visited Members" haveCount={baseSnap.vVisited.length} total={totalM} compareHave={cmpSnap.vVisited.length} barCls="bg-emerald-600" haveLabel="Visited" missingLabel="Visit 0" onClickHave={() => openList('Visited', baseSnap.vVisited, scopedMembers, 'Visited', 'Not Visited', 'have')} onClickMissing={() => openList('Visited', baseSnap.vVisited, scopedMembers, 'Visited', 'Not Visited', 'missing')} />
              <MemberPairRow label="Unity Visited Members" haveCount={baseSnap.vUnity.length} total={totalM} compareHave={cmpSnap.vUnity.length} barCls="bg-violet-600" haveLabel="Unity" missingLabel="No Unity" onClickHave={() => openList('Unity Visit', baseSnap.vUnity, scopedMembers, 'Unity Visit', 'No Unity', 'have')} onClickMissing={() => openList('Unity Visit', baseSnap.vUnity, scopedMembers, 'Unity Visit', 'No Unity', 'missing')} />
            </div>
          )}

          {subTab === 'units' && (
            <div className="care-card rounded-3xl p-4 space-y-2">
              {unitRows.map((u) => (
                <MemberPairRow key={u.unitId} label={u.label} haveCount={u.snap.vVisited.length} total={u.members.length} barCls="bg-pink-600" haveLabel="Visited" missingLabel="0" onClickHave={() => openList(u.label, u.snap.vVisited, u.members, 'Visited', 'Not Visited', 'have')} onClickMissing={() => openList(u.label, u.snap.vVisited, u.members, 'Visited', 'Not Visited', 'missing')} />
              ))}
            </div>
          )}

          {subTab === 'compare' && (
            <div className="care-card rounded-3xl p-4 space-y-3">
              <h3 className="text-sm font-black">Visited Members Trend</h3>
              <TrendBarChart points={trendSnaps.map((t) => ({ label: t.label, value: t.snap.vVisited.length }))} color="#e11d48" />
            </div>
          )}
        </div>
      )}

      {/* NESTED MEMBERS STRUCTURE TREE: Zion -> Age -> Group -> Unit */}
      {subTab === 'ranking' && (
        <div className="care-card rounded-3xl p-3 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setRankDir('structure')}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold cursor-pointer ${
                  rankDir === 'structure'
                    ? 'bg-indigo-950 border-amber-400 text-amber-200 shadow-xs'
                    : 'bg-purple-50 border-purple-200 text-indigo-950'
                }`}
              >
                Structure Order
              </button>
              {isMonthly && (
                <button
                  type="button"
                  onClick={() => setRankDir('growth')}
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                    rankDir === 'growth'
                      ? 'bg-violet-700 border-amber-300 text-amber-100 shadow-xs'
                      : 'bg-white border-purple-200 text-slate-700'
                  }`}
                >
                  <TrendingUp className="w-3 h-3" />
                  Most Improved
                </button>
              )}
              <button
                type="button"
                onClick={() => setRankDir('top')}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                  rankDir === 'top'
                    ? 'bg-emerald-600 border-emerald-700 text-white shadow-xs'
                    : 'bg-white border-purple-200 text-slate-700'
                }`}
              >
                <ArrowUp className="w-3 h-3" />
                Top
              </button>
              <button
                type="button"
                onClick={() => setRankDir('lower')}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer ${
                  rankDir === 'lower'
                    ? 'bg-rose-600 border-rose-700 text-white shadow-xs'
                    : 'bg-white border-purple-200 text-slate-700'
                }`}
              >
                <ArrowDown className="w-3 h-3" />
                Lower
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setExpandedNodes(new Set(hierarchyTree.allExpandableKeys))}
                className="px-2.5 py-1 rounded-lg border border-purple-200 bg-white hover:bg-purple-50 text-[10px] font-extrabold text-indigo-950 cursor-pointer"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={() => setExpandedNodes(new Set())}
                className="px-2.5 py-1 rounded-lg border border-purple-200 bg-white hover:bg-purple-50 text-[10px] font-extrabold text-slate-700 cursor-pointer"
              >
                Collapse All
              </button>
            </div>
          </div>

          <p className="text-[10px] font-bold text-slate-500">
            Tap any <strong>Zion → Age → Group → Unit</strong> row to open inside it · Tap green/rose pill for names list!
          </p>

          <div className="space-y-2">
            {(() => {
              const levelMeta = [
                { badge: 'bg-indigo-950 text-amber-200 border-amber-400', tag: 'Zion', indent: 'pl-0', border: 'border-amber-300' },
                { badge: 'bg-pink-100 text-pink-900 border-pink-400', tag: 'Age', indent: 'pl-3 sm:pl-5', border: 'border-pink-300' },
                { badge: 'bg-violet-100 text-violet-900 border-violet-400', tag: 'Group', indent: 'pl-6 sm:pl-10', border: 'border-violet-300' },
                { badge: 'bg-sky-100 text-sky-900 border-sky-400', tag: 'Unit', indent: 'pl-9 sm:pl-14', border: 'border-sky-300' },
              ];

              const renderNode = (
                node: (typeof hierarchyTree.roots)[number],
                depth: number,
                pathLabel: string
              ): React.ReactNode => {
                const lm = levelMeta[Math.min(depth, 3)];
                const hasKids = node.children.length > 0;
                const isOpen = expandedNodes.has(node.key);
                const fullPath = pathLabel ? `${pathLabel} · ${node.label}` : node.label;
                const missingCount = Math.max(0, node.members.length - node.haveMembers.length);

                return (
                  <div key={node.key} className="space-y-1.5">
                    <div className={lm.indent}>
                      <div className={`p-2 rounded-2xl bg-slate-50 border ${lm.border} space-y-1.5`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => hasKids && toggleNode(node.key)}
                            className={`inline-flex items-center gap-1.5 text-left min-w-0 ${hasKids ? 'cursor-pointer' : 'cursor-default'}`}
                          >
                            {hasKids ? (
                              isOpen ? (
                                <ChevronDown className="w-4 h-4 text-indigo-950 shrink-0" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-indigo-950 shrink-0" />
                              )
                            ) : (
                              <span className="w-4 shrink-0" />
                            )}
                            <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-black shrink-0 ${lm.badge}`}>
                              {node.label}
                            </span>
                            <span className="text-[10px] font-bold text-slate-500 whitespace-nowrap">
                              {lm.tag} · {node.members.length} members
                            </span>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isMonthly && (
                              <DeltaBadge current={node.haveMembers.length} compare={node.cmpCount} />
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                openList(
                                  fullPath,
                                  node.haveMembers,
                                  node.members,
                                  rankingLabels.have,
                                  rankingLabels.miss,
                                  'have'
                                )
                              }
                              className="px-2 py-0.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 border border-emerald-500 text-emerald-900 text-[10px] font-black tabular-nums cursor-pointer"
                            >
                              {rankingLabels.have}: {node.haveMembers.length} ({node.pct}%)
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openList(
                                  fullPath,
                                  node.haveMembers,
                                  node.members,
                                  rankingLabels.have,
                                  rankingLabels.miss,
                                  'missing'
                                )
                              }
                              className="px-2 py-0.5 rounded-lg bg-rose-100 hover:bg-rose-200 border border-rose-400 text-rose-800 text-[10px] font-black tabular-nums cursor-pointer"
                            >
                              {rankingLabels.miss}: {missingCount} ({pct(missingCount, node.members.length)}%)
                            </button>
                          </div>
                        </div>

                        <div className="h-1.5 w-full rounded-full bg-rose-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${rankingLabels.bar}`}
                            style={{ width: `${Math.min(100, Math.max(0, node.pct))}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {hasKids && isOpen && (
                      <div className="space-y-1.5">
                        {node.children.map((ch) => renderNode(ch, depth + 1, fullPath))}
                      </div>
                    )}
                  </div>
                );
              };

              return hierarchyTree.roots.map((r) => renderNode(r, 0, ''));
            })()}
          </div>
        </div>
      )}

      {/* REUSABLE MEMBER NAMES LIST MODAL (Have vs Missing!) */}
      {modal &&
        createPortal(
          <div className="fixed inset-0 z-[130] bg-indigo-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
            <div className="w-full max-w-xl rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
              <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-purple-900 to-amber-900 border-b-2 border-amber-400/70 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <Users className="w-5 h-5 text-amber-300 shrink-0" />
                  <h3 className="text-sm sm:text-base font-black truncate" style={{ color: '#FFFFFF' }}>
                    {modal.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 bg-purple-50 border-b border-purple-200 space-y-2 shrink-0">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setModalTab('have')}
                    className={`py-2 rounded-xl text-xs font-extrabold border-2 cursor-pointer ${
                      modalTab === 'have'
                        ? 'bg-emerald-600 border-emerald-700 text-white shadow-xs'
                        : 'bg-white border-emerald-300 text-emerald-900'
                    }`}
                  >
                    {modal.haveLabel || 'Have'} ({modal.haveMembers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setModalTab('missing')}
                    className={`py-2 rounded-xl text-xs font-extrabold border-2 cursor-pointer ${
                      modalTab === 'missing'
                        ? 'bg-rose-600 border-rose-700 text-white shadow-xs'
                        : 'bg-white border-rose-300 text-rose-800'
                    }`}
                  >
                    {modal.missingLabel || 'No'} ({modal.missingMembers.length})
                  </button>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={modalSearch}
                    onChange={(e) => setModalSearch(e.target.value)}
                    placeholder="Search member name / Life No..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-purple-300 bg-white text-xs font-bold outline-none"
                  />
                </div>
              </div>

              <div className="overflow-y-auto flex-1 divide-y divide-purple-100">
                {modalFilteredMembers.length === 0 ? (
                  <p className="py-10 text-center text-xs font-bold text-slate-500">
                    No members in this list.
                  </p>
                ) : (
                  modalFilteredMembers.map((m, i) => {
                    const f = getMemberHierarchyFields(m, fullHierarchy);
                    return (
                      <div key={m.id} className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-amber-50/60">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="min-w-[24px] h-5 px-1 rounded-md bg-purple-100 text-indigo-950 text-[10px] font-extrabold tabular-nums flex items-center justify-center shrink-0">
                            {i + 1}
                          </span>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => emitOpenMemberProfile(m)}
                              className="font-extrabold text-xs text-indigo-950 hover:text-violet-700 hover:underline truncate block cursor-pointer"
                            >
                              {m.name}
                            </button>
                            <p className="text-[10px] font-bold text-slate-500 truncate">
                              {f.area} · {f.age} · G{stripPrefixNum(f.group)} · U{stripPrefixNum(f.unit)}
                              {m.lifeNumber ? ` · ${formatLifeNumber(m.lifeNumber, careUser, m.id)}` : ''}
                            </p>
                          </div>
                        </div>
                        {m.phone && (
                          <a href={`tel:${m.phone}`} className="text-[10px] font-extrabold text-sky-700 hover:underline shrink-0">
                            {m.phone}
                          </a>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
