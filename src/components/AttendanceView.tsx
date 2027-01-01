import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import { saveAttendanceReason, toggleAttendanceSlot } from '../services/careService';
import type {
  AttendanceCellValue,
  AttendanceFocusBucket,
  AttendanceSlot,
  AttendanceSubView,
  AttendanceTargetEntry,
  Member,
  MemberMonthRecord,
} from '../types/care';
import {
  AttendanceFocusPanel,
  AttendanceTargetPanel,
} from './AttendanceFocusTargetPanel';
import { getAttendanceCodeMeta, type AttendanceSlotValue } from '../utils/attendanceCodes';
import {
  ATTENDANCE_REASON_GROUPS,
  getReasonCodeMeta,
  NON_ATTENDANCE_REASON_GROUPS,
} from '../utils/memberMeta';
import { ReasonCodePickerModal } from './ReasonCodePickerModal';
import { AttendanceCodePicker } from './AttendanceCodePicker';
import {
  buildAttendanceBreakdown,
  CodeBreakdownCard,
} from './CodeBreakdownPanel';
import { computeMemberStats, getDaysInMonth, getMonthWeeks, shiftMonthKey } from '../utils/calendar';
import { fastCacheSync } from '../utils/fastCache';
import { getHierarchyIndex, getMemberHierarchyFields, memberMatchesSearch } from '../utils/scope';
import { getAgeOrderIndex, stripPrefixNum } from '../utils/ordering';
import { EMPTY_MINI_FILTER, HierarchyFilterBar, type MiniHierarchyFilter } from './HierarchyFilterBar';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { LeaderInputAccessBadge } from './InputWindowControl';
import { getDateEditStatus } from '../utils/inputWindow';
import { CuteSelect } from './CuteSelect';
import { StickyTableScroll } from './StickyTableScroll';
import { emitOpenMemberProfile, useHierarchyTagsVisible } from '../utils/careEvents';
import { ViewModeBar, type ViewMode } from './ViewModeBar';
import { PaginationBar, usePagination } from './PaginationBar';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarCheck2,
  Crosshair,
  Filter,
  Pin,
  PinOff,
  Sparkles,
  Table2,
  Target,
  Users,
} from 'lucide-react';
import { CompactSearch } from './CompactSearch';

interface AttendanceViewProps {
  scope: ScopeSelection;
  requestedSubView?: {
    view: AttendanceSubView;
    focusBucket?: AttendanceFocusBucket;
    targetPeriodFilter?: 'all' | 'W1' | 'W2' | 'W3' | 'W4' | 'W5' | 'selected_days';
    ts: number;
  } | null;
}

type AttendanceFilter = 'all' | '0w' | '1w_plus' | '4w_plus' | 'exact_1' | 'exact_2' | 'exact_3';
type SortBy =
  | 'format'
  | 'name_asc'
  | 'name_desc'
  | 'total_desc'
  | 'total_asc'
  | 'last_desc'
  | 'last_asc'
  | 'two_desc'
  | 'two_asc'
  | 'three_desc'
  | 'three_asc'
  | 'status_desc'
  | 'status_asc';

type AttExtraColKey =
  | 'reasonNon'
  | 'reasonAtt'
  | 'thisMonth'
  | 'lastMonth'
  | 'twoMonths'
  | 'threeMonths'
  | 'status';

interface AttExtraColMeta {
  key: AttExtraColKey;
  label: string;
  width: number;
  headerCls: string;
}

const ATT_EXTRA_COLS: AttExtraColMeta[] = [
  { key: 'reasonNon', label: 'Reason for Nonattendance', width: 140, headerCls: 'text-rose-900 bg-rose-100' },
  { key: 'reasonAtt', label: 'Reason for Attendance', width: 140, headerCls: 'text-emerald-900 bg-emerald-100' },
  { key: 'thisMonth', label: 'This Month', width: 84, headerCls: 'text-violet-900 bg-violet-100' },
  { key: 'lastMonth', label: 'Last Month', width: 80, headerCls: 'text-indigo-900 bg-indigo-100' },
  { key: 'twoMonths', label: 'Two Months Ago', width: 86, headerCls: 'text-sky-900 bg-sky-100' },
  { key: 'threeMonths', label: 'Three Months Ago', width: 88, headerCls: 'text-slate-900 bg-slate-200' },
  { key: 'status', label: 'Status', width: 86, headerCls: 'text-pink-900 bg-pink-100' },
];

const ATT_MEMBER_COL_W = 160;
const ATT_PINNED_KEY = 'care_att_pinned_cols';

function loadAttPinned(): AttExtraColKey[] {
  try {
    const raw = localStorage.getItem(ATT_PINNED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as string[];
    const valid = new Set(ATT_EXTRA_COLS.map((c) => c.key));
    return parsed.filter((k): k is AttExtraColKey => valid.has(k as AttExtraColKey));
  } catch {
    return [];
  }
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({ scope, requestedSubView }) => {
  const {
    careUser,
    monthKey,
    prevMonthKey,
    scopedHierarchy,
    fullHierarchy,
    recordsByMember,
    prevRecordsByMember,
    globalInputRule,
    effectiveInputRule,
  } = useCare();
  const isAdmin = careUser?.role === 'admin';
  const tagsVisible = useHierarchyTagsVisible();
  const [attSubView, setAttSubView] = useState<AttendanceSubView>(
    requestedSubView?.view || 'input'
  );
  const [focusBucket, setFocusBucket] = useState<AttendanceFocusBucket>(
    requestedSubView?.focusBucket || '1w'
  );
  const [targetsByMember, setTargetsByMember] = useState<Record<string, AttendanceTargetEntry>>({});

  useEffect(() => {
    if (!requestedSubView) return;
    setAttSubView(requestedSubView.view);
    if (requestedSubView.focusBucket) setFocusBucket(requestedSubView.focusBucket);
  }, [requestedSubView?.ts, requestedSubView?.view, requestedSubView?.focusBucket]);

  // Real-time Attendance Target entries for the active month
  useEffect(() => {
    if (!careUser || careUser.status === 'inactive') {
      setTargetsByMember({});
      return;
    }
    const qTargets = query(
      collection(db, 'attendanceTargets'),
      where('monthKey', '==', monthKey)
    );
    const unsub = onSnapshot(
      qTargets,
      (snap) => {
        const map: Record<string, AttendanceTargetEntry> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as AttendanceTargetEntry;
          if (data?.memberId) map[data.memberId] = { ...data, id: d.id };
        });
        setTargetsByMember(map);
      },
      () => {
        setTargetsByMember({});
      }
    );
    return () => unsub();
  }, [careUser, monthKey]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<AttendanceFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('format');
  const [slotSort, setSlotSort] = useState<{ dateStr: string; slot: AttendanceSlot; dir: 'desc' | 'asc' } | null>(null);
  const [hFilter, setHFilter] = useState<MiniHierarchyFilter>(EMPTY_MINI_FILTER);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [reasonPicker, setReasonPicker] = useState<{
    member: Member;
    field: 'reasonNonattendance' | 'reasonAttendance';
    currentValue: string;
  } | null>(null);
  const [pinnedCols, setPinnedCols] = useState<AttExtraColKey[]>(loadAttPinned);

  const togglePinCol = (key: AttExtraColKey) => {
    setPinnedCols((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try {
        localStorage.setItem(ATT_PINNED_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const prev2MonthKey = useMemo(() => shiftMonthKey(monthKey, -2), [monthKey]);
  const prev3MonthKey = useMemo(() => shiftMonthKey(monthKey, -3), [monthKey]);
  const [prev2Records, setPrev2Records] = useState<Record<string, MemberMonthRecord>>(() =>
    fastCacheSync.getRecords(prev2MonthKey)
  );
  const [prev3Records, setPrev3Records] = useState<Record<string, MemberMonthRecord>>(() =>
    fastCacheSync.getRecords(prev3MonthKey)
  );

  // Lazily fetch month-2 and month-3 records (cached in fastCacheSync — zero slowdown!)
  useEffect(() => {
    setPrev2Records(fastCacheSync.getRecords(prev2MonthKey));
    setPrev3Records(fastCacheSync.getRecords(prev3MonthKey));
    if (!careUser || careUser.status === 'inactive') return;
    let cancelled = false;
    const loadMonth = (key: string, setter: (m: Record<string, MemberMonthRecord>) => void) => {
      getDocs(query(collection(db, 'records'), where('monthKey', '==', key)))
        .then((snap) => {
          if (cancelled) return;
          const map: Record<string, MemberMonthRecord> = {};
          snap.docs.forEach((d) => {
            const data = d.data() as MemberMonthRecord;
            map[data.memberId] = { ...data, id: d.id };
          });
          setter(map);
          fastCacheSync.setRecords(key, map);
        })
        .catch(() => {});
    };
    loadMonth(prev2MonthKey, setPrev2Records);
    loadMonth(prev3MonthKey, setPrev3Records);
    return () => {
      cancelled = true;
    };
  }, [prev2MonthKey, prev3MonthKey, careUser]);
  const [pickerState, setPickerState] = useState<{
    member: Member;
    dateStr: string;
    slot: AttendanceSlot;
    slotLabel: string;
    currentValue: AttendanceSlotValue;
    anchorRect: DOMRect | null;
  } | null>(null);

  const weeks = useMemo(() => getMonthWeeks(monthKey), [monthKey]);
  const daysInMonth = useMemo(() => getDaysInMonth(monthKey), [monthKey]);
  const prevWeeks = useMemo(() => getMonthWeeks(prevMonthKey), [prevMonthKey]);
  const prevDays = useMemo(() => getDaysInMonth(prevMonthKey), [prevMonthKey]);
  const prev2Weeks = useMemo(() => getMonthWeeks(prev2MonthKey), [prev2MonthKey]);
  const prev2Days = useMemo(() => getDaysInMonth(prev2MonthKey), [prev2MonthKey]);
  const prev3Weeks = useMemo(() => getMonthWeeks(prev3MonthKey), [prev3MonthKey]);
  const prev3Days = useMemo(() => getDaysInMonth(prev3MonthKey), [prev3MonthKey]);

  const scopedMembers = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

  const rows = useMemo(() => {
    return scopedMembers.map((member) => {
      const record = recordsByMember[member.id];
      const stats = computeMemberStats(record, weeks, daysInMonth);
      const lastTotal = computeMemberStats(prevRecordsByMember[member.id], prevWeeks, prevDays).attendanceTotal;
      const twoTotal = computeMemberStats(prev2Records[member.id], prev2Weeks, prev2Days).attendanceTotal;
      const threeTotal = computeMemberStats(prev3Records[member.id], prev3Weeks, prev3Days).attendanceTotal;
      return { member, record, stats, lastTotal, twoTotal, threeTotal };
    });
  }, [
    scopedMembers,
    recordsByMember,
    prevRecordsByMember,
    prev2Records,
    prev3Records,
    weeks,
    daysInMonth,
    prevWeeks,
    prevDays,
    prev2Weeks,
    prev2Days,
    prev3Weeks,
    prev3Days,
  ]);

  const hFilterOptions = useMemo(() => {
    const ages = new Set<string>();
    const groups = new Set<string>();
    const units = new Set<string>();
    scopedMembers.forEach((m) => {
      const f = getMemberHierarchyFields(m, fullHierarchy);
      if (f.age !== '—') ages.add(f.age);
      if (f.group !== '—') groups.add(stripPrefixNum(f.group));
      if (f.unit !== '—') units.add(stripPrefixNum(f.unit));
    });
    const nat = (arr: string[]) => arr.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return {
      ages: Array.from(ages).sort((a, b) => getAgeOrderIndex({ name: a }) - getAgeOrderIndex({ name: b })),
      groups: nat(Array.from(groups)),
      units: nat(Array.from(units)),
    };
  }, [scopedMembers, fullHierarchy]);

  const filteredRows = useMemo(() => {
    let list = rows;
    if (search.trim()) {
      list = list.filter(({ member }) => memberMatchesSearch(member, search, fullHierarchy));
    }
    if (hFilter.age || hFilter.group || hFilter.unit) {
      list = list.filter(({ member }) => {
        const f = getMemberHierarchyFields(member, fullHierarchy);
        if (hFilter.age && f.age !== hFilter.age) return false;
        if (hFilter.group && stripPrefixNum(f.group) !== hFilter.group) return false;
        if (hFilter.unit && stripPrefixNum(f.unit) !== hFilter.unit) return false;
        return true;
      });
    }
    if (filter === '0w') list = list.filter((r) => r.stats.attendanceTotal === 0);
    if (filter === '1w_plus') list = list.filter((r) => r.stats.is1W);
    if (filter === '4w_plus') list = list.filter((r) => r.stats.is4W);
    if (filter === 'exact_1') list = list.filter((r) => r.stats.attendanceTotal === 1);
    if (filter === 'exact_2') list = list.filter((r) => r.stats.attendanceTotal === 2);
    if (filter === 'exact_3') list = list.filter((r) => r.stats.attendanceTotal === 3);

    if (slotSort) {
      const slotRank = (val: AttendanceCellValue | undefined): number => {
        if (val === undefined || val === null || val === false) return -1;
        if (val === true) return 1000;
        return typeof val === 'number' ? val : 0;
      };
      return [...list].sort((a, b) => {
        const av = slotRank(a.record?.attendance?.[slotSort.dateStr]?.[slotSort.slot]);
        const bv = slotRank(b.record?.attendance?.[slotSort.dateStr]?.[slotSort.slot]);
        if (av !== bv) return slotSort.dir === 'desc' ? bv - av : av - bv;
        return a.member.name.localeCompare(b.member.name);
      });
    }

    if (sortBy === 'format') return list;
    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return a.member.name.localeCompare(b.member.name);
      if (sortBy === 'name_desc') return b.member.name.localeCompare(a.member.name);
      if (sortBy === 'total_desc') return b.stats.attendanceTotal - a.stats.attendanceTotal;
      if (sortBy === 'total_asc') return a.stats.attendanceTotal - b.stats.attendanceTotal;
      if (sortBy === 'last_desc') return b.lastTotal - a.lastTotal;
      if (sortBy === 'last_asc') return a.lastTotal - b.lastTotal;
      if (sortBy === 'two_desc') return b.twoTotal - a.twoTotal;
      if (sortBy === 'two_asc') return a.twoTotal - b.twoTotal;
      if (sortBy === 'three_desc') return b.threeTotal - a.threeTotal;
      if (sortBy === 'three_asc') return a.threeTotal - b.threeTotal;
      const rank = (s: typeof a.stats) => (s.is4W ? 2 : s.is1W ? 1 : 0);
      const diff = rank(b.stats) - rank(a.stats);
      if (sortBy === 'status_desc') return diff !== 0 ? diff : b.stats.attendanceTotal - a.stats.attendanceTotal;
      return diff !== 0 ? -diff : a.stats.attendanceTotal - b.stats.attendanceTotal;
    });
  }, [rows, search, hFilter, filter, sortBy, slotSort, fullHierarchy]);

  const toggleHistSort = (descKey: SortBy, ascKey: SortBy) => {
    setSlotSort(null);
    setSortBy((prev) => (prev === descKey ? ascKey : prev === ascKey ? 'format' : descKey));
  };

  const toggleSlotSort = (dateStr: string | null | undefined, slot: AttendanceSlot) => {
    if (!dateStr) return;
    setSortBy('format');
    setSlotSort((prev) => {
      if (!prev || prev.dateStr !== dateStr || prev.slot !== slot) return { dateStr, slot, dir: 'desc' };
      if (prev.dir === 'desc') return { dateStr, slot, dir: 'asc' };
      return null;
    });
  };

  const attResetKey = `${scope.projectId}|${scope.areaId}|${scope.ageId}|${scope.groupId}|${scope.unitId}|${search}|${filter}|${sortBy}|${slotSort ? `${slotSort.dateStr}:${slotSort.slot}:${slotSort.dir}` : ''}|${hFilter.age}|${hFilter.group}|${hFilter.unit}`;
  const pagination = usePagination(filteredRows, 50, attResetKey);

  const allSelected =
    filteredRows.length > 0 && filteredRows.every((r) => selectedIds.has(r.member.id));
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleSelectAll = () => {
    if (allSelected) setSelectedIds(new Set());
    else setSelectedIds(new Set(filteredRows.map((r) => r.member.id)));
  };

  // Weekly metrics: This Week (unique >=1 in that week) / 1 W (cumulative >=1 from W1..this week) / 4 W (cumulative >=4 from W1..this week)
  const weeklySummary = useMemo(() => {
    return weeks.map((w, idx) => {
      let thisWeek = 0;
      let cum1W = 0;
      let cum4W = 0;
      let totalSessions = 0;

      filteredRows.forEach(({ stats }) => {
        const wCount = stats.weeklyAttendanceCounts[idx] ?? 0;
        if (wCount >= 1) thisWeek += 1;
        totalSessions += wCount;

        let cumSum = 0;
        for (let j = 0; j <= idx; j++) {
          cumSum += stats.weeklyAttendanceCounts[j] ?? 0;
        }
        if (cumSum >= 1) cum1W += 1;
        if (cumSum >= 4) cum4W += 1;
      });

      return { week: w, thisWeek, cum1W, cum4W, totalSessions };
    });
  }, [weeks, filteredRows]);

  const totals = useMemo(() => {
    let oneW = 0;
    let fourW = 0;
    let zeroW = 0;
    let grandSessions = 0;
    filteredRows.forEach(({ stats }) => {
      if (stats.attendanceTotal === 0) zeroW += 1;
      if (stats.is1W) oneW += 1;
      if (stats.is4W) fourW += 1;
      grandSessions += stats.attendanceTotal;
    });
    return { oneW, fourW, zeroW, grandSessions };
  }, [filteredRows]);

  const codeBreakdown = useMemo(() => buildAttendanceBreakdown(filteredRows), [filteredRows]);

  const handleSetCode = async (
    member: Member,
    dateStr: string,
    slot: AttendanceSlot,
    nextCode: number | null
  ) => {
    if (!careUser) return;
    if (!getDateEditStatus(dateStr, careUser, globalInputRule).allowed) return;
    const key = `${member.id}_${dateStr}_${slot}`;
    setBusyKey(key);
    try {
      await toggleAttendanceSlot(monthKey, member, dateStr, slot, nextCode, careUser);
    } finally {
      setBusyKey(null);
    }
  };

  const openPicker = (
    e: React.MouseEvent<HTMLButtonElement>,
    member: Member,
    dateStr: string,
    slot: AttendanceSlot,
    slotLabel: string,
    currentValue: AttendanceCellValue | undefined
  ) => {
    if (!getDateEditStatus(dateStr, careUser, globalInputRule).allowed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setPickerState({
      member,
      dateStr,
      slot,
      slotLabel,
      currentValue,
      anchorRect: rect,
    });
  };

  const weekBgPalette = [
    'bg-pink-50 border-pink-100',
    'bg-violet-50 border-violet-100',
    'bg-sky-50 border-sky-100',
    'bg-emerald-50 border-emerald-100',
    'bg-amber-50 border-amber-100',
  ];

  const weekHeaderPalette = [
    'bg-gradient-to-r from-rose-900 to-rose-800 text-amber-50',
    'bg-gradient-to-r from-purple-950 to-indigo-900 text-amber-50',
    'bg-gradient-to-r from-indigo-950 to-blue-900 text-amber-50',
    'bg-gradient-to-r from-emerald-950 to-teal-900 text-amber-50',
    'bg-gradient-to-r from-amber-800 to-amber-700 text-amber-50',
  ];

  const scopedTargetCount = useMemo(
    () => rows.reduce((sum, r) => sum + (targetsByMember[r.member.id] ? 1 : 0), 0),
    [rows, targetsByMember]
  );

  return (
    <div className="space-y-2">
      {/* Attendance Mode Switcher: Input Table | Focus (1-4 Worship) | Target (Plan & Notes) */}
      <div className="care-card rounded-2xl p-1.5 space-y-1.5">
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => setAttSubView('input')}
            className={`px-2 py-2 sm:px-3 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-w-0 ${
              attSubView === 'input'
                ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-50 border-amber-400 shadow-xs'
                : 'bg-white text-indigo-950 border-purple-200 hover:border-amber-400'
            }`}
          >
            <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-black truncate">
              <Table2 className="w-3.5 h-3.5 shrink-0" />
              <span>Input Table</span>
            </span>
            <span
              className={`text-[9px] font-bold leading-none ${
                attSubView === 'input' ? 'text-amber-200/90' : 'text-slate-500'
              }`}
            >
              Enter data
            </span>
          </button>

          <button
            type="button"
            onClick={() => setAttSubView('focus')}
            className={`px-2 py-2 sm:px-3 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-w-0 ${
              attSubView === 'focus'
                ? 'bg-gradient-to-r from-violet-700 to-purple-800 text-amber-50 border-amber-300 shadow-xs'
                : 'bg-white text-indigo-950 border-purple-200 hover:border-violet-400'
            }`}
          >
            <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-black truncate">
              <Crosshair className="w-3.5 h-3.5 shrink-0" />
              <span>Focus</span>
              <span className="hidden sm:inline px-1.5 py-0.5 rounded-full bg-amber-300/90 text-indigo-950 text-[9px] font-black leading-none">
                For 1–4W
              </span>
            </span>
            <span
              className={`text-[9px] font-bold leading-none ${
                attSubView === 'focus' ? 'text-amber-200/90' : 'text-slate-500'
              }`}
            >
              Auto list
            </span>
          </button>

          <button
            type="button"
            onClick={() => setAttSubView('target')}
            className={`px-2 py-2 sm:px-3 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-w-0 ${
              attSubView === 'target'
                ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white border-amber-200 shadow-xs'
                : 'bg-white text-indigo-950 border-purple-200 hover:border-amber-400'
            }`}
          >
            <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-black truncate">
              <Target className="w-3.5 h-3.5 shrink-0" />
              <span>Target</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[9px] font-black leading-none tabular-nums ${
                  attSubView === 'target'
                    ? 'bg-white/25 text-white'
                    : 'bg-amber-100 text-amber-900 border border-amber-400'
                }`}
              >
                {scopedTargetCount}
              </span>
            </span>
            <span
              className={`text-[9px] font-bold leading-none ${
                attSubView === 'target' ? 'text-amber-100/95' : 'text-slate-500'
              }`}
            >
              Plan &amp; notes
            </span>
          </button>
        </div>

        {attSubView === 'focus' && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-purple-100">
            <span className="text-[9px] font-black uppercase text-slate-400 shrink-0 px-1">
              Filter:
            </span>
            {(
              [
                ['1w', 'For 1W'],
                ['2w', 'For 2W'],
                ['3w', 'For 3W'],
                ['4w', 'For 4W'],
              ] as [AttendanceFocusBucket, string][]
            ).map(([fb, lbl]) => (
              <button
                key={fb}
                type="button"
                onClick={() => setFocusBucket(fb)}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black border whitespace-nowrap shrink-0 cursor-pointer ${
                  focusBucket === fb
                    ? 'bg-indigo-950 border-amber-400 text-amber-200'
                    : 'bg-purple-50 border-purple-200 text-indigo-950 hover:border-amber-400'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        )}
      </div>

      {attSubView === 'focus' ? (
        <AttendanceFocusPanel
          monthKey={monthKey}
          rows={rows}
          fullHierarchy={fullHierarchy}
          careUser={careUser}
          targetsByMember={targetsByMember}
          bucket={focusBucket}
          onBucketChange={setFocusBucket}
          onOpenTargetView={() => setAttSubView('target')}
        />
      ) : attSubView === 'target' ? (
        <AttendanceTargetPanel
          monthKey={monthKey}
          rows={rows}
          recordsByMember={recordsByMember}
          fullHierarchy={fullHierarchy}
          careUser={careUser}
          targetsByMember={targetsByMember}
          requestedPeriodFilter={requestedSubView?.targetPeriodFilter}
          requestedPeriodTs={requestedSubView?.ts}
        />
      ) : (
        <>
      {/* Ultra-compact KPI Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <LeaderInputAccessBadge rule={effectiveInputRule} isAdmin={isAdmin} />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-pink-500">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Members</span>
          <span className="text-sm font-black text-slate-800 tabular-nums">{filteredRows.length}</span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-emerald-500">
          <span className="text-[10px] font-bold text-slate-500 uppercase">1 W</span>
          <span className="text-sm font-black text-emerald-600 tabular-nums">{totals.oneW}</span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-violet-500">
          <span className="text-[10px] font-bold text-slate-500 uppercase">4 W</span>
          <span className="text-sm font-black text-violet-600 tabular-nums">{totals.fourW}</span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-rose-500">
          <span className="text-[10px] font-bold text-slate-500 uppercase">0 W</span>
          <span className="text-sm font-black text-rose-600 tabular-nums">{totals.zeroW}</span>
        </div>
      </div>

      {/* Compact Filter, Search, Sort & View Mode Bar */}
      <div className="care-card rounded-xl px-2 py-1.5 flex flex-col lg:flex-row lg:items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 flex-1">
          <CompactSearch value={search} onChange={setSearch} focusRingClass="focus:border-pink-400" />
          <div className="flex items-center gap-1">
            <Filter className="w-3 h-3 text-pink-500 hidden sm:block" />
            <CuteSelect
              value={filter}
              onChange={(v) => setFilter(v as AttendanceFilter)}
              tone="pink"
              size="xs"
              menuTitle="Worship Filter"
              options={[
                { value: 'all', label: 'All Worship' },
                { value: '0w', label: '0 W', sublabel: '0 Worship' },
                { value: '1w_plus', label: '1 W (≥1)', sublabel: 'At least 1 worship' },
                { value: '4w_plus', label: '4 W (4+)', sublabel: '4 or more worships' },
                { value: 'exact_1', label: 'Exact 1 Worship' },
                { value: 'exact_2', label: 'Exact 2 Worship' },
                { value: 'exact_3', label: 'Exact 3 Worship' },
              ]}
            />
          </div>
          <div className="flex items-center gap-1">
            <ArrowUpDown className="w-3 h-3 text-violet-500" />
            <CuteSelect
              value={sortBy}
              onChange={(v) => {
                setSlotSort(null);
                setSortBy(v as SortBy);
              }}
              tone="violet"
              size="xs"
              menuTitle="Sort Members"
              options={[
                { value: 'format', label: 'Format Order' },
                { value: 'name_asc', label: 'Name A → Z' },
                { value: 'name_desc', label: 'Name Z → A' },
                { value: 'total_desc', label: 'Most Attended' },
                { value: 'total_asc', label: 'Least Attended' },
                { value: 'status_desc', label: 'Status 4W → 0W' },
                { value: 'status_asc', label: 'Status 0W → 4W' },
              ]}
            />
          </div>
        </div>

        <div className="flex items-center justify-between lg:justify-end gap-1.5 flex-wrap">
          <HierarchyFilterBar
            value={hFilter}
            onChange={setHFilter}
            options={hFilterOptions}
            selectedCount={selectedIds.size}
            allSelected={allSelected}
            onToggleSelectAll={toggleSelectAll}
            onClearSelection={() => setSelectedIds(new Set())}
          />
          <ViewModeBar value={viewMode} onChange={setViewMode} />
        </div>
      </div>

      {/* VIEW 1: TABLE VIEW */}
      {viewMode === 'table' && (() => {
        const pinnedMetas = pinnedCols
          .map((k) => ATT_EXTRA_COLS.find((c) => c.key === k)!)
          .filter(Boolean);
        const unpinnedMetas = ATT_EXTRA_COLS.filter((c) => !pinnedCols.includes(c.key));
        const leftByKey: Partial<Record<AttExtraColKey, number>> = {};
        let accLeft = ATT_MEMBER_COL_W;
        pinnedMetas.forEach((m) => {
          leftByKey[m.key] = accLeft;
          accLeft += m.width;
        });
        const lastPinnedKey = pinnedMetas.length > 0 ? pinnedMetas[pinnedMetas.length - 1].key : null;

        const renderExtraTh = (meta: AttExtraColMeta, isPinned: boolean) => {
          const isLastPinned = isPinned && meta.key === lastPinnedKey;
          const sortPair: [SortBy, SortBy] | null =
            meta.key === 'thisMonth'
              ? ['total_desc', 'total_asc']
              : meta.key === 'lastMonth'
              ? ['last_desc', 'last_asc']
              : meta.key === 'twoMonths'
              ? ['two_desc', 'two_asc']
              : meta.key === 'threeMonths'
              ? ['three_desc', 'three_asc']
              : meta.key === 'status'
              ? ['status_desc', 'status_asc']
              : null;
          const isDesc = sortPair ? sortBy === sortPair[0] : false;
          const isAsc = sortPair ? sortBy === sortPair[1] : false;
          return (
            <th
              key={`eh-${meta.key}`}
              rowSpan={3}
              style={{
                width: `${meta.width}px`,
                minWidth: `${meta.width}px`,
                maxWidth: `${meta.width}px`,
                ...(isPinned ? { left: `${leftByKey[meta.key]}px` } : {}),
              }}
              className={`${isPinned ? 'sticky z-30' : ''} px-1.5 py-2 text-center font-extrabold ${meta.headerCls} border-b border-l border-purple-200 ${
                isLastPinned ? 'sticky-col-shadow border-r-2 border-r-amber-400' : ''
              } select-none align-middle`}
            >
              <div className="flex flex-col items-center justify-center gap-1">
                <button
                  type="button"
                  onClick={() => togglePinCol(meta.key)}
                  title={isPinned ? `Unpin ${meta.label}` : `Pin ${meta.label} beside Member`}
                  className={`p-0.5 rounded-md border cursor-pointer transition-all ${
                    isPinned
                      ? 'bg-amber-400 border-amber-500 text-indigo-950'
                      : 'bg-white/75 border-slate-300 text-slate-600 hover:border-amber-500'
                  }`}
                >
                  {isPinned ? <Pin className="w-2.5 h-2.5" /> : <PinOff className="w-2.5 h-2.5" />}
                </button>
                {sortPair ? (
                  <button
                    type="button"
                    onClick={() => toggleHistSort(sortPair[0], sortPair[1])}
                    className="inline-flex items-center justify-center gap-0.5 leading-tight text-[10px] font-extrabold cursor-pointer hover:underline"
                    title={`Sort by ${meta.label}`}
                  >
                    <span>{meta.label}</span>
                    {isDesc ? (
                      <ArrowDown className="w-2.5 h-2.5 shrink-0" />
                    ) : isAsc ? (
                      <ArrowUp className="w-2.5 h-2.5 shrink-0" />
                    ) : (
                      <ArrowUpDown className="w-2.5 h-2.5 opacity-45 shrink-0" />
                    )}
                  </button>
                ) : (
                  <span className="leading-tight text-[10px] font-extrabold">{meta.label}</span>
                )}
              </div>
            </th>
          );
        };

        const renderExtraTd = (
          meta: AttExtraColMeta,
          row: (typeof rows)[number],
          isPinned: boolean
        ) => {
          const isLastPinned = isPinned && meta.key === lastPinnedKey;
          const stickyStyle = {
            width: `${meta.width}px`,
            minWidth: `${meta.width}px`,
            maxWidth: `${meta.width}px`,
            ...(isPinned ? { left: `${leftByKey[meta.key]}px` } : {}),
          };
          const tdBase = `${isPinned ? 'sticky z-20 bg-white' : ''} px-1.5 py-2 text-center border-l border-purple-100 ${
            isLastPinned ? 'sticky-col-shadow border-r-2 border-r-amber-400' : ''
          }`;
          if (meta.key === 'reasonNon') {
            const val = row.record?.reasonNonattendance || '';
            const info = getReasonCodeMeta(val, NON_ATTENDANCE_REASON_GROUPS);
            const needsNonReason = row.lastTotal > 0 && row.stats.attendanceTotal === 0 && !val.trim();
            return (
              <td key={`ec-${meta.key}`} style={stickyStyle} className={`${tdBase} ${isPinned ? '' : 'bg-rose-50/20'}`}>
                <button
                  type="button"
                  onClick={() =>
                    setReasonPicker({
                      member: row.member,
                      field: 'reasonNonattendance',
                      currentValue: val,
                    })
                  }
                  title={
                    info
                      ? `${info.code}: ${info.label} (${info.category})`
                      : needsNonReason
                      ? 'Attended last month, 0 this month — please select Reason for Nonattendance'
                      : val || 'Select Reason for Nonattendance'
                  }
                  className={`w-full min-h-[28px] px-1.5 py-1 rounded-lg border text-[11px] font-extrabold tabular-nums truncate cursor-pointer transition-all ${
                    info
                      ? `${info.badgeCls} shadow-xs`
                      : val
                      ? 'bg-rose-100 border-rose-400 text-rose-900'
                      : needsNonReason
                      ? 'care-reason-blink-rose border-rose-500 text-rose-700'
                      : 'bg-white border-purple-200 text-slate-400 hover:border-rose-400'
                  }`}
                >
                  {info ? info.code : val || (needsNonReason ? 'Add!' : '—')}
                </button>
              </td>
            );
          }
          if (meta.key === 'reasonAtt') {
            const val = row.record?.reasonAttendance || '';
            const info = getReasonCodeMeta(val, ATTENDANCE_REASON_GROUPS);
            const needsAttReason = row.lastTotal === 0 && row.stats.attendanceTotal > 0 && !val.trim();
            return (
              <td key={`ec-${meta.key}`} style={stickyStyle} className={`${tdBase} ${isPinned ? '' : 'bg-emerald-50/20'}`}>
                <button
                  type="button"
                  onClick={() =>
                    setReasonPicker({
                      member: row.member,
                      field: 'reasonAttendance',
                      currentValue: val,
                    })
                  }
                  title={
                    info
                      ? `${info.code}: ${info.label}`
                      : needsAttReason
                      ? "0 last month, attended this month — please select Reason for Attendance"
                      : val || 'Select Reason for Attendance'
                  }
                  className={`w-full min-h-[28px] px-1.5 py-1 rounded-lg border text-[11px] font-extrabold tabular-nums truncate cursor-pointer transition-all ${
                    info
                      ? `${info.badgeCls} shadow-xs`
                      : val
                      ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                      : needsAttReason
                      ? 'care-reason-blink-emerald border-emerald-500 text-emerald-800'
                      : 'bg-white border-purple-200 text-slate-400 hover:border-emerald-400'
                  }`}
                >
                  {info ? info.code : val || (needsAttReason ? 'Add!' : '—')}
                </button>
              </td>
            );
          }
          if (meta.key === 'thisMonth') {
            return (
              <td key={`ec-${meta.key}`} style={stickyStyle} className={`${tdBase} font-extrabold text-sm text-violet-700 ${isPinned ? '' : 'bg-violet-50/40'}`}>
                {row.stats.attendanceTotal}
              </td>
            );
          }
          if (meta.key === 'lastMonth') {
            return (
              <td key={`ec-${meta.key}`} style={stickyStyle} className={`${tdBase} font-extrabold text-sm text-indigo-700 ${isPinned ? '' : 'bg-indigo-50/35'}`}>
                {row.lastTotal}
              </td>
            );
          }
          if (meta.key === 'twoMonths') {
            return (
              <td key={`ec-${meta.key}`} style={stickyStyle} className={`${tdBase} font-extrabold text-sm text-sky-700 ${isPinned ? '' : 'bg-sky-50/35'}`}>
                {row.twoTotal}
              </td>
            );
          }
          if (meta.key === 'threeMonths') {
            return (
              <td key={`ec-${meta.key}`} style={stickyStyle} className={`${tdBase} font-extrabold text-sm text-slate-700 ${isPinned ? '' : 'bg-slate-100/50'}`}>
                {row.threeTotal}
              </td>
            );
          }
          return (
            <td key={`ec-${meta.key}`} style={stickyStyle} className={`${tdBase} ${isPinned ? '' : 'bg-pink-50/30'}`}>
              <WorshipBadge is4W={row.stats.is4W} is1W={row.stats.is1W} />
            </td>
          );
        };

        const renderExtraFt = (meta: AttExtraColMeta, isPinned: boolean) => {
          const isLastPinned = isPinned && meta.key === lastPinnedKey;
          const style = {
            width: `${meta.width}px`,
            minWidth: `${meta.width}px`,
            maxWidth: `${meta.width}px`,
            ...(isPinned ? { left: `${leftByKey[meta.key]}px` } : {}),
          };
          const cls = `${isPinned ? 'sticky z-20' : ''} px-1.5 py-2 text-center whitespace-nowrap border-l border-purple-200 ${
            isLastPinned ? 'sticky-col-shadow border-r-2 border-r-amber-400' : ''
          }`;
          if (meta.key === 'thisMonth') {
            return (
              <td key={`ef-${meta.key}`} style={style} className={`${cls} bg-violet-100/90`}>
                <div className="text-xs font-extrabold">
                  <span className="text-rose-700">{totals.zeroW}</span>
                  <span className="text-slate-500 mx-1">/</span>
                  <span className="text-emerald-800">{totals.oneW}</span>
                </div>
                <div className="text-[9px] font-bold text-slate-600 mt-0.5">0 / 1+</div>
              </td>
            );
          }
          if (meta.key === 'status') {
            return (
              <td key={`ef-${meta.key}`} style={style} className={`${cls} bg-pink-100/90`}>
                <div className="text-xs font-extrabold">
                  <span className="text-emerald-800">{totals.oneW}</span>
                  <span className="text-slate-500 mx-1">/</span>
                  <span className="text-violet-800">{totals.fourW}</span>
                </div>
                <div className="text-[9px] font-bold text-slate-600 mt-0.5">1W / 4W</div>
              </td>
            );
          }
          return (
            <td key={`ef-${meta.key}`} style={style} className={`${cls} bg-purple-50 text-[10px] text-slate-400`}>
              —
            </td>
          );
        };

        return (
        <div className="rounded-3xl bg-white border border-purple-100 shadow-sm overflow-x-clip">
          <StickyTableScroll>
            <table className="w-full border-collapse text-xs">
              <thead>
                {/* Row 1: Week Group Headers */}
                <tr>
                  <th
                    rowSpan={3}
                    style={{ width: `${ATT_MEMBER_COL_W}px`, minWidth: `${ATT_MEMBER_COL_W}px`, maxWidth: `${ATT_MEMBER_COL_W}px` }}
                    className={`sticky left-0 z-30 bg-white px-3 py-3 text-left font-extrabold text-slate-800 border-b border-r border-purple-100 ${
                      lastPinnedKey ? '' : 'sticky-col-shadow'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <CalendarCheck2 className="w-4 h-4 text-pink-500 shrink-0" />
                      Member
                    </div>
                  </th>
                  {pinnedMetas.map((m) => renderExtraTh(m, true))}
                  {weeks.map((w, idx) => (
                    <th
                      key={w.weekKey}
                      colSpan={4}
                      className={`px-2 py-2 text-center font-extrabold tracking-wide border-r border-white/40 whitespace-nowrap ${
                        weekHeaderPalette[idx % weekHeaderPalette.length]
                      }`}
                    >
                      {w.label}
                    </th>
                  ))}
                  {unpinnedMetas.map((m) => renderExtraTh(m, false))}
                </tr>

                {/* Row 2: T, S1, S2, S3 (Clickable Sort!) */}
                <tr>
                  {weeks.map((w, idx) => {
                    const bg = weekBgPalette[idx % weekBgPalette.length];
                    const renderSlotTh = (
                      slot: AttendanceSlot,
                      dateStr: string | null | undefined,
                      textCls: string,
                      extraCls = ''
                    ) => {
                      const activeDir =
                        slotSort && slotSort.dateStr === dateStr && slotSort.slot === slot
                          ? slotSort.dir
                          : null;
                      return (
                        <th
                          onClick={() => toggleSlotSort(dateStr, slot)}
                          title={dateStr ? `Click to sort by ${w.label} ${slot}` : undefined}
                          className={`px-1 py-1.5 text-center font-extrabold ${textCls} border-b ${extraCls} ${bg} ${
                            dateStr ? 'cursor-pointer hover:brightness-95 select-none' : ''
                          }`}
                        >
                          <span className="inline-flex items-center justify-center gap-0.5">
                            {slot}
                            {activeDir === 'desc' && <ArrowDown className="w-2.5 h-2.5" />}
                            {activeDir === 'asc' && <ArrowUp className="w-2.5 h-2.5" />}
                          </span>
                        </th>
                      );
                    };
                    return (
                      <React.Fragment key={`${w.weekKey}-slots`}>
                        {renderSlotTh('T', w.tuesdayDate, 'text-rose-600')}
                        {renderSlotTh('S1', w.saturdayDate, 'text-violet-700')}
                        {renderSlotTh('S2', w.saturdayDate, 'text-sky-700')}
                        {renderSlotTh('S3', w.saturdayDate, 'text-emerald-700', 'border-r')}
                      </React.Fragment>
                    );
                  })}
                </tr>

                {/* Row 3: Dates */}
                <tr>
                  {weeks.map((w, idx) => {
                    const bg = weekBgPalette[idx % weekBgPalette.length];
                    return (
                      <React.Fragment key={`${w.weekKey}-dates`}>
                        <th className={`px-1 py-1 text-center text-[10px] font-bold text-slate-500 border-b whitespace-nowrap ${bg}`}>
                          {w.tuesdayDisplay}
                        </th>
                        <th
                          colSpan={3}
                          className={`px-1 py-1 text-center text-[10px] font-bold text-slate-500 border-b border-r whitespace-nowrap ${bg}`}
                        >
                          {w.saturdayDisplay}
                        </th>
                      </React.Fragment>
                    );
                  })}
                </tr>
              </thead>

              <tbody>
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={weeks.length * 4 + ATT_EXTRA_COLS.length + 1}
                      className="py-10 text-center text-slate-400 font-semibold"
                    >
                      No members match the current filter.
                    </td>
                  </tr>
                ) : (
                  pagination.pageItems.map((row, rowIdx) => {
                    const { member, record } = row;
                    return (
                    <tr
                      key={member.id}
                      className="hover:bg-pink-50/40 border-b border-purple-50"
                    >
                      <td
                        style={{ width: `${ATT_MEMBER_COL_W}px`, minWidth: `${ATT_MEMBER_COL_W}px`, maxWidth: `${ATT_MEMBER_COL_W}px` }}
                        className={`sticky left-0 z-20 bg-white px-2.5 py-2.5 border-r border-purple-100 ${
                          lastPinnedKey ? '' : 'sticky-col-shadow'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleSelect(member.id)}
                            title={selectedIds.has(member.id) ? 'Selected (click to unselect)' : 'Click to select'}
                            className={`min-w-[22px] h-5 px-1 rounded-md text-[10px] font-extrabold tabular-nums flex items-center justify-center shrink-0 cursor-pointer transition-all border ${
                              selectedIds.has(member.id)
                                ? 'bg-amber-400 border-amber-500 text-indigo-950 shadow-xs'
                                : 'bg-purple-50 border-purple-200 text-indigo-900 hover:border-amber-400'
                            }`}
                          >
                            {pagination.startIdx + rowIdx + 1}
                          </button>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => emitOpenMemberProfile(member)}
                              className="font-extrabold text-slate-800 hover:text-violet-700 hover:underline text-left truncate max-w-[105px] block cursor-pointer"
                              title={`Open full profile for ${member.name}`}
                            >
                              {member.name}
                            </button>
                            {tagsVisible && (
                              <p className="text-[10px] font-bold text-slate-500 truncate max-w-[105px]">
                                {(() => {
                                  const f = getMemberHierarchyFields(member, fullHierarchy);
                                  return `${f.age} · ${stripPrefixNum(f.group)} · ${stripPrefixNum(f.unit)}`;
                                })()}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      {pinnedMetas.map((m) => renderExtraTd(m, row, true))}

                      {weeks.map((w, wIdx) => {
                        const tueVal = w.tuesdayDate ? record?.attendance?.[w.tuesdayDate]?.T : undefined;
                        const satEntry = w.saturdayDate ? record?.attendance?.[w.saturdayDate] : undefined;
                        const s1Val = satEntry?.S1;
                        const s2Val = satEntry?.S2;
                        const s3Val = satEntry?.S3;
                        const bg = weekBgPalette[wIdx % weekBgPalette.length];
                        const tueStatus = w.tuesdayDate
                          ? getDateEditStatus(w.tuesdayDate, careUser, globalInputRule)
                          : { allowed: false, reason: '' };
                        const satStatus = w.saturdayDate
                          ? getDateEditStatus(w.saturdayDate, careUser, globalInputRule)
                          : { allowed: false, reason: '' };

                        return (
                          <React.Fragment key={`${member.id}-${w.weekKey}`}>
                            <SlotCell
                              value={tueVal}
                              disabled={!w.tuesdayDate}
                              locked={!tueStatus.allowed}
                              lockReason={tueStatus.reason}
                              busy={busyKey === `${member.id}_${w.tuesdayDate}_T`}
                              cellClass={bg}
                              onClick={(e) =>
                                w.tuesdayDate &&
                                tueStatus.allowed &&
                                openPicker(
                                  e,
                                  member,
                                  w.tuesdayDate,
                                  'T',
                                  `${w.label} · Tuesday (${w.tuesdayDisplay})`,
                                  tueVal
                                )
                              }
                            />
                            <SlotCell
                              value={s1Val}
                              disabled={!w.saturdayDate}
                              locked={!satStatus.allowed}
                              lockReason={satStatus.reason}
                              busy={busyKey === `${member.id}_${w.saturdayDate}_S1`}
                              cellClass={bg}
                              onClick={(e) =>
                                w.saturdayDate &&
                                satStatus.allowed &&
                                openPicker(
                                  e,
                                  member,
                                  w.saturdayDate,
                                  'S1',
                                  `${w.label} · Sat S1 (${w.saturdayDisplay})`,
                                  s1Val
                                )
                              }
                            />
                            <SlotCell
                              value={s2Val}
                              disabled={!w.saturdayDate}
                              locked={!satStatus.allowed}
                              lockReason={satStatus.reason}
                              busy={busyKey === `${member.id}_${w.saturdayDate}_S2`}
                              cellClass={bg}
                              onClick={(e) =>
                                w.saturdayDate &&
                                satStatus.allowed &&
                                openPicker(
                                  e,
                                  member,
                                  w.saturdayDate,
                                  'S2',
                                  `${w.label} · Sat S2 (${w.saturdayDisplay})`,
                                  s2Val
                                )
                              }
                            />
                            <SlotCell
                              value={s3Val}
                              disabled={!w.saturdayDate}
                              locked={!satStatus.allowed}
                              lockReason={satStatus.reason}
                              busy={busyKey === `${member.id}_${w.saturdayDate}_S3`}
                              cellClass={`${bg} border-r`}
                              onClick={(e) =>
                                w.saturdayDate &&
                                satStatus.allowed &&
                                openPicker(
                                  e,
                                  member,
                                  w.saturdayDate,
                                  'S3',
                                  `${w.label} · Sat S3 (${w.saturdayDisplay})`,
                                  s3Val
                                )
                              }
                            />
                          </React.Fragment>
                        );
                      })}

                      {unpinnedMetas.map((m) => renderExtraTd(m, row, false))}
                    </tr>
                    );
                  })
                )}
              </tbody>

              {/* Updated Weekly Totals Footer */}
              {filteredRows.length > 0 && (
                <tfoot>
                  <tr className="bg-purple-50 border-t-2 border-purple-200 font-extrabold text-slate-700">
                    <td
                      style={{ width: `${ATT_MEMBER_COL_W}px`, minWidth: `${ATT_MEMBER_COL_W}px`, maxWidth: `${ATT_MEMBER_COL_W}px` }}
                      className={`sticky left-0 z-20 bg-purple-50 px-2.5 py-2.5 border-r border-purple-200 ${
                        lastPinnedKey ? '' : 'sticky-col-shadow'
                      }`}
                    >
                      <div className="flex items-center gap-1 text-[10px] text-violet-800 whitespace-nowrap">
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        Wk / 1W / 4W
                      </div>
                    </td>
                    {pinnedMetas.map((m) => renderExtraFt(m, true))}
                    {weeklySummary.map(({ week, thisWeek, cum1W, cum4W }) => (
                      <td
                        key={`sum-${week.weekKey}`}
                        colSpan={4}
                        className="px-2 py-2 text-center border-r border-purple-200 whitespace-nowrap"
                      >
                        <div className="text-xs font-extrabold">
                          <span className="text-sky-700">{thisWeek}</span>
                          <span className="text-slate-500 mx-1">/</span>
                          <span className="text-emerald-700">{cum1W}</span>
                          <span className="text-slate-500 mx-1">/</span>
                          <span className="text-violet-700">{cum4W}</span>
                        </div>
                        <div className="text-[10px] font-bold text-slate-600 mt-0.5">
                          Wk / 1W / 4W
                        </div>
                      </td>
                    ))}
                    {unpinnedMetas.map((m) => renderExtraFt(m, false))}
                  </tr>
                </tfoot>
              )}
            </table>
          </StickyTableScroll>
        </div>
        );
      })()}

      {/* VIEW 2: GRID VIEW */}
      {viewMode === 'grid' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
          {filteredRows.length === 0 ? (
            <EmptyCard />
          ) : (
            filteredRows.map(({ member, record, stats }) => (
              <div key={member.id} className="care-card rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => emitOpenMemberProfile(member)}
                      className="text-sm font-extrabold text-slate-800 hover:text-violet-700 hover:underline text-left truncate block cursor-pointer"
                      title={`Open full profile for ${member.name}`}
                    >
                      {member.name}
                    </button>
                    <p className="text-[11px] font-semibold text-violet-500 truncate">
                      {getHierarchyIndex(fullHierarchy).units.get(member.unitId)?.name || ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2 py-0.5 rounded-lg bg-violet-50 text-violet-700 text-xs font-extrabold">
                      {stats.attendanceTotal}
                    </span>
                    <WorshipBadge is4W={stats.is4W} is1W={stats.is1W} />
                  </div>
                </div>

                <div className="space-y-1.5">
                  {weeks.map((w, idx) => {
                    const tueVal = w.tuesdayDate ? record?.attendance?.[w.tuesdayDate]?.T : undefined;
                    const satEntry = w.saturdayDate ? record?.attendance?.[w.saturdayDate] : undefined;
                    const s1Val = satEntry?.S1;
                    const s2Val = satEntry?.S2;
                    const s3Val = satEntry?.S3;
                    const tueOk = Boolean(
                      w.tuesdayDate && getDateEditStatus(w.tuesdayDate, careUser, globalInputRule).allowed
                    );
                    const satOk = Boolean(
                      w.saturdayDate && getDateEditStatus(w.saturdayDate, careUser, globalInputRule).allowed
                    );
                    return (
                      <div
                        key={w.weekKey}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl border ${
                          weekBgPalette[idx % weekBgPalette.length]
                        }`}
                      >
                        <span className="text-[11px] font-extrabold text-slate-600">
                          {w.shortLabel}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <MiniSlotBtn
                            label="T"
                            value={tueVal}
                            disabled={!w.tuesdayDate || !tueOk}
                            onClick={(e) =>
                              w.tuesdayDate &&
                              tueOk &&
                              openPicker(
                                e,
                                member,
                                w.tuesdayDate,
                                'T',
                                `${w.label} · Tuesday (${w.tuesdayDisplay})`,
                                tueVal
                              )
                            }
                          />
                          <MiniSlotBtn
                            label="S1"
                            value={s1Val}
                            disabled={!w.saturdayDate || !satOk}
                            onClick={(e) =>
                              w.saturdayDate &&
                              satOk &&
                              openPicker(
                                e,
                                member,
                                w.saturdayDate,
                                'S1',
                                `${w.label} · Sat S1 (${w.saturdayDisplay})`,
                                s1Val
                              )
                            }
                          />
                          <MiniSlotBtn
                            label="S2"
                            value={s2Val}
                            disabled={!w.saturdayDate || !satOk}
                            onClick={(e) =>
                              w.saturdayDate &&
                              satOk &&
                              openPicker(
                                e,
                                member,
                                w.saturdayDate,
                                'S2',
                                `${w.label} · Sat S2 (${w.saturdayDisplay})`,
                                s2Val
                              )
                            }
                          />
                          <MiniSlotBtn
                            label="S3"
                            value={s3Val}
                            disabled={!w.saturdayDate || !satOk}
                            onClick={(e) =>
                              w.saturdayDate &&
                              satOk &&
                              openPicker(
                                e,
                                member,
                                w.saturdayDate,
                                'S3',
                                `${w.label} · Sat S3 (${w.saturdayDisplay})`,
                                s3Val
                              )
                            }
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* VIEW 3: LIST VIEW */}
      {viewMode === 'list' && (
        <div className="care-card rounded-3xl divide-y divide-purple-50 overflow-hidden">
          {filteredRows.length === 0 ? (
            <EmptyCard />
          ) : (
            pagination.pageItems.map(({ member, stats }) => (
              <div
                key={member.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-pink-50/40 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => emitOpenMemberProfile(member)}
                    className="text-sm font-extrabold text-slate-800 hover:text-violet-700 hover:underline text-left truncate block cursor-pointer"
                    title={`Open full profile for ${member.name}`}
                  >
                    {member.name}
                  </button>
                  <MemberHierarchyBadges member={member} hierarchy={fullHierarchy} compact />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {weeks.map((w, i) => (
                    <span
                      key={w.weekKey}
                      className={`w-6 h-6 rounded-lg text-[11px] font-extrabold border flex items-center justify-center ${
                        (stats.weeklyAttendanceCounts[i] ?? 0) > 0
                          ? 'bg-emerald-100 border-emerald-500 text-emerald-800'
                          : 'bg-slate-200 border-slate-400 text-slate-800'
                      }`}
                      title={`${w.label}: ${stats.weeklyAttendanceCounts[i] ?? 0}`}
                    >
                      {stats.weeklyAttendanceCounts[i] ?? 0}
                    </span>
                  ))}
                  <span className="ml-1 px-2.5 py-1 rounded-xl bg-violet-100 text-violet-700 text-xs font-extrabold">
                    {stats.attendanceTotal}
                  </span>
                  <WorshipBadge is4W={stats.is4W} is1W={stats.is1W} />
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* VIEW 4: SUMMARY VIEW */}
      {viewMode === 'summary' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
            {weeklySummary.map(({ week, thisWeek, cum1W, cum4W, totalSessions }, idx) => (
              <div key={week.weekKey} className="care-card rounded-3xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span
                    className={`px-3 py-1 rounded-xl text-xs font-extrabold ${
                      weekHeaderPalette[idx % weekHeaderPalette.length]
                    }`}
                  >
                    {week.label}
                  </span>
                  <span className="text-[11px] font-bold text-slate-400">{week.rangeLabel}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-2xl bg-sky-50 p-2.5">
                    <div className="text-xl font-extrabold text-sky-600">{thisWeek}</div>
                    <div className="text-[10px] font-bold text-sky-500 uppercase">This Week</div>
                  </div>
                  <div className="rounded-2xl bg-emerald-50 p-2.5">
                    <div className="text-xl font-extrabold text-emerald-600">{cum1W}</div>
                    <div className="text-[10px] font-bold text-emerald-500 uppercase">1 W (Cum)</div>
                  </div>
                  <div className="rounded-2xl bg-violet-50 p-2.5">
                    <div className="text-xl font-extrabold text-violet-600">{cum4W}</div>
                    <div className="text-[10px] font-bold text-violet-500 uppercase">4 W (Cum)</div>
                  </div>
                </div>
                <p className="text-[11px] font-semibold text-slate-400 text-right">
                  Total check-ins this week: <strong className="text-pink-600">{totalSessions}</strong>
                </p>
              </div>
            ))}
          </div>
          <CodeBreakdownCard
            title="Attendance Category & Code Totals"
            subtitle="All Full, Partial (Late), Other Church & Individual Worship entries"
            icon={<CalendarCheck2 className="w-4 h-4" />}
            total={codeBreakdown.total}
            totalLabel="Check-ins"
            groups={codeBreakdown.groups}
          />
        </div>
      )}
      {viewMode !== 'summary' && (
        <PaginationBar
          page={pagination.page}
          pageSize={pagination.pageSize}
          totalItems={pagination.totalItems}
          totalPages={pagination.totalPages}
          startIdx={pagination.startIdx}
          endIdx={pagination.endIdx}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
        />
      )}

      <AttendanceCodePicker
        open={Boolean(pickerState)}
        anchorRect={pickerState?.anchorRect || null}
        memberName={pickerState?.member.name || ''}
        slotLabel={pickerState?.slotLabel || ''}
        currentValue={pickerState?.currentValue}
        onSelect={(code) => {
          if (pickerState) {
            void handleSetCode(pickerState.member, pickerState.dateStr, pickerState.slot, code);
          }
        }}
        onClose={() => setPickerState(null)}
      />

      <ReasonCodePickerModal
        open={Boolean(reasonPicker)}
        title={
          reasonPicker?.field === 'reasonNonattendance'
            ? 'Reason for Nonattendance'
            : 'Reason for Attendance'
        }
        memberName={reasonPicker?.member.name || ''}
        currentValue={reasonPicker?.currentValue || ''}
        groups={
          reasonPicker?.field === 'reasonNonattendance'
            ? NON_ATTENDANCE_REASON_GROUPS
            : ATTENDANCE_REASON_GROUPS
        }
        onSelect={(val) => {
          if (reasonPicker && careUser) {
            void saveAttendanceReason(monthKey, reasonPicker.member, reasonPicker.field, val, careUser);
          }
        }}
        onClose={() => setReasonPicker(null)}
      />
        </>
      )}
    </div>
  );
};

const WorshipBadge: React.FC<{ is4W: boolean; is1W: boolean }> = ({ is4W, is1W }) =>
  is4W ? (
    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-gradient-to-r from-violet-600 to-pink-600 border border-amber-300/80 text-white text-[10px] font-extrabold shadow-xs">
      <Sparkles className="w-2.5 h-2.5" />4 W
    </span>
  ) : is1W ? (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-500 text-emerald-800 text-[10px] font-extrabold">
      1 W
    </span>
  ) : (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-100 border border-rose-400 text-rose-800 text-[10px] font-extrabold">
      0 W
    </span>
  );

const MiniSlotBtn: React.FC<{
  label: string;
  value: AttendanceSlotValue;
  disabled: boolean;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}> = ({ label, value, disabled, onClick }) => {
  const meta = getAttendanceCodeMeta(value);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={meta ? `${label} — ${meta.code}: ${meta.option.label}` : `Set ${label} attendance code`}
      className={`min-w-[38px] h-7 px-1.5 rounded-lg border-2 text-[11px] font-extrabold tabular-nums transition-all cursor-pointer disabled:opacity-45 ${
        meta ? `${meta.group.cellCls} shadow-xs` : 'bg-white border-slate-400 text-slate-700 hover:border-amber-500'
      }`}
    >
      {meta ? meta.code : label}
    </button>
  );
};

const EmptyCard: React.FC = () => (
  <div className="col-span-full py-10 text-center text-slate-500 text-xs font-bold">
    No members match the current filter.
  </div>
);

const SlotCell: React.FC<{
  value: AttendanceSlotValue;
  disabled: boolean;
  locked?: boolean;
  lockReason?: string;
  busy: boolean;
  cellClass: string;
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
}> = ({ value, disabled, locked = false, lockReason, busy, cellClass, onClick }) => {
  const meta = getAttendanceCodeMeta(value);
  return (
    <td className={`px-1 py-1.5 text-center ${cellClass}`}>
      {disabled ? (
        <span className="text-slate-500 font-bold text-xs">—</span>
      ) : (
        <button
          type="button"
          disabled={busy || locked}
          onClick={onClick}
          title={
            locked
              ? lockReason || 'Locked'
              : meta
              ? `${meta.code}: ${meta.option.label}`
              : 'Click to select attendance code'
          }
          className={`min-w-[40px] h-8 px-1.5 rounded-xl border-2 flex items-center justify-center mx-auto text-xs font-extrabold tabular-nums transition-all ${
            locked ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
          } ${
            meta
              ? `${meta.group.cellCls} shadow-sm ${locked ? '' : 'scale-[1.03]'}`
              : locked
              ? 'bg-slate-100 border-slate-300 text-slate-400'
              : 'bg-white border-slate-400 text-slate-400 hover:border-amber-500 hover:bg-amber-50/40'
          } ${busy ? 'opacity-50' : ''}`}
        >
          {meta ? meta.code : ''}
        </button>
      )}
    </td>
  );
};
