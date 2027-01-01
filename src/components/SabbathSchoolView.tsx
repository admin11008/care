import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import { toggleSabbathSchoolWeek } from '../services/careService';
import type { CategorySubView, CategorySubViewRequest, Member, MemberMonthRecord } from '../types/care';
import {
  CategoryFocusPanel,
  CategoryModeBar,
  CategoryTargetPanel,
  useCategoryTargets,
  type CategoryFocusMemberRow,
} from './CategoryFocusTarget';
import { getMonthWeeks, shiftMonthKey, type WeekSchedule } from '../utils/calendar';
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
import { CompactSearch } from './CompactSearch';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BookMarked,
  Check,
  Filter,
  Pin,
  PinOff,
  Users,
} from 'lucide-react';

interface SabbathSchoolViewProps {
  scope: ScopeSelection;
  requestedSubView?: CategorySubViewRequest | null;
}

type SSFilter = 'all' | '0w' | '1w' | '2w' | '3w' | '4w_plus';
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

type SSExtraColKey = 'thisMonth' | 'lastMonth' | 'twoMonths' | 'threeMonths' | 'status';

interface SSExtraColMeta {
  key: SSExtraColKey;
  label: string;
  width: number;
  headerCls: string;
}

const SS_EXTRA_COLS: SSExtraColMeta[] = [
  { key: 'thisMonth', label: 'This Month', width: 84, headerCls: 'text-violet-900 bg-violet-100' },
  { key: 'lastMonth', label: 'Last Month', width: 80, headerCls: 'text-indigo-900 bg-indigo-100' },
  { key: 'twoMonths', label: 'Two Months Ago', width: 86, headerCls: 'text-sky-900 bg-sky-100' },
  { key: 'threeMonths', label: 'Three Months Ago', width: 88, headerCls: 'text-slate-900 bg-slate-200' },
  { key: 'status', label: 'Status', width: 82, headerCls: 'text-pink-900 bg-pink-100' },
];

const SS_MEMBER_COL_W = 160;
const SS_PINNED_KEY = 'care_ss_pinned_cols';

function loadSSPinned(): SSExtraColKey[] {
  try {
    const raw = localStorage.getItem(SS_PINNED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as string[];
    const valid = new Set(SS_EXTRA_COLS.map((c) => c.key));
    return parsed.filter((k): k is SSExtraColKey => valid.has(k as SSExtraColKey));
  } catch {
    return [];
  }
}

function getSabbathWeeks(monthKey: string): WeekSchedule[] {
  return getMonthWeeks(monthKey).filter((w) => Boolean(w.saturdayDate));
}

function countSabbathTicks(record: MemberMonthRecord | undefined, weeks: WeekSchedule[]): number {
  const ss = record?.sabbathSchool;
  if (!ss) return 0;
  let total = 0;
  for (const w of weeks) {
    if (ss[w.weekKey]) total += 1;
  }
  return total;
}

/** Distinct color badge for 0W, 1W, 2W, 3W, 4W, 5W */
function getStatusBadgeStyle(count: number): { label: string; cls: string } {
  if (count <= 0) {
    return {
      label: '0W',
      cls: 'bg-rose-100 border-rose-400 text-rose-800',
    };
  }
  if (count === 1) {
    return {
      label: '1W',
      cls: 'bg-amber-100 border-amber-500 text-amber-900',
    };
  }
  if (count === 2) {
    return {
      label: '2W',
      cls: 'bg-sky-100 border-sky-500 text-sky-900',
    };
  }
  if (count === 3) {
    return {
      label: '3W',
      cls: 'bg-violet-100 border-violet-500 text-violet-900',
    };
  }
  if (count === 4) {
    return {
      label: '4W',
      cls: 'bg-emerald-100 border-emerald-500 text-emerald-900',
    };
  }
  return {
    label: `${count}W`,
    cls: 'bg-teal-100 border-teal-500 text-teal-900',
  };
}

export const SabbathSchoolView: React.FC<SabbathSchoolViewProps> = ({ scope, requestedSubView }) => {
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
  const [subView, setSubView] = useState<CategorySubView>(requestedSubView?.view || 'input');
  const [focusBucket, setFocusBucket] = useState<string>(requestedSubView?.focusBucket || '1w');
  const targetsByMember = useCategoryTargets('sabbath_school', monthKey, careUser);

  useEffect(() => {
    if (!requestedSubView) return;
    setSubView(requestedSubView.view);
    if (requestedSubView.focusBucket) setFocusBucket(requestedSubView.focusBucket);
  }, [requestedSubView?.ts, requestedSubView?.view, requestedSubView?.focusBucket]);

  const isAdmin = careUser?.role === 'admin';
  const tagsVisible = useHierarchyTagsVisible();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<SSFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('format');
  const [weekSort, setWeekSort] = useState<{ weekKey: string; dir: 'desc' | 'asc' } | null>(null);
  const [hFilter, setHFilter] = useState<MiniHierarchyFilter>(EMPTY_MINI_FILTER);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [pinnedCols, setPinnedCols] = useState<SSExtraColKey[]>(loadSSPinned);

  const togglePinCol = (key: SSExtraColKey) => {
    setPinnedCols((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try {
        localStorage.setItem(SS_PINNED_KEY, JSON.stringify(next));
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

  // Lazily fetch month-2 & month-3 records (cached in fastCacheSync)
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

  const weeks = useMemo(() => getSabbathWeeks(monthKey), [monthKey]);
  const prevWeeks = useMemo(() => getSabbathWeeks(prevMonthKey), [prevMonthKey]);
  const prev2Weeks = useMemo(() => getSabbathWeeks(prev2MonthKey), [prev2MonthKey]);
  const prev3Weeks = useMemo(() => getSabbathWeeks(prev3MonthKey), [prev3MonthKey]);

  const scopedMembers = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

  const rows = useMemo(() => {
    return scopedMembers.map((member) => {
      const record = recordsByMember[member.id];
      const total = countSabbathTicks(record, weeks);
      const lastTotal = countSabbathTicks(prevRecordsByMember[member.id], prevWeeks);
      const twoTotal = countSabbathTicks(prev2Records[member.id], prev2Weeks);
      const threeTotal = countSabbathTicks(prev3Records[member.id], prev3Weeks);
      return { member, record, total, lastTotal, twoTotal, threeTotal };
    });
  }, [
    scopedMembers,
    recordsByMember,
    prevRecordsByMember,
    prev2Records,
    prev3Records,
    weeks,
    prevWeeks,
    prev2Weeks,
    prev3Weeks,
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
    if (filter === '0w') list = list.filter((r) => r.total === 0);
    else if (filter === '1w') list = list.filter((r) => r.total === 1);
    else if (filter === '2w') list = list.filter((r) => r.total === 2);
    else if (filter === '3w') list = list.filter((r) => r.total === 3);
    else if (filter === '4w_plus') list = list.filter((r) => r.total >= 4);

    const copy = [...list];
    if (weekSort) {
      copy.sort((a, b) => {
        const av = a.record?.sabbathSchool?.[weekSort.weekKey] ? 1 : 0;
        const bv = b.record?.sabbathSchool?.[weekSort.weekKey] ? 1 : 0;
        if (av !== bv) return weekSort.dir === 'desc' ? bv - av : av - bv;
        return 0;
      });
    } else if (sortBy === 'name_asc') copy.sort((a, b) => a.member.name.localeCompare(b.member.name));
    else if (sortBy === 'name_desc') copy.sort((a, b) => b.member.name.localeCompare(a.member.name));
    else if (sortBy === 'total_desc' || sortBy === 'status_desc') copy.sort((a, b) => b.total - a.total);
    else if (sortBy === 'total_asc' || sortBy === 'status_asc') copy.sort((a, b) => a.total - b.total);
    else if (sortBy === 'last_desc') copy.sort((a, b) => b.lastTotal - a.lastTotal);
    else if (sortBy === 'last_asc') copy.sort((a, b) => a.lastTotal - b.lastTotal);
    else if (sortBy === 'two_desc') copy.sort((a, b) => b.twoTotal - a.twoTotal);
    else if (sortBy === 'two_asc') copy.sort((a, b) => a.twoTotal - b.twoTotal);
    else if (sortBy === 'three_desc') copy.sort((a, b) => b.threeTotal - a.threeTotal);
    else if (sortBy === 'three_asc') copy.sort((a, b) => a.threeTotal - b.threeTotal);
    return copy;
  }, [rows, search, filter, sortBy, weekSort, hFilter, fullHierarchy]);

  const ssResetKey = `sabbath_school:${monthKey}:${scope.projectId || ''}:${scope.areaId || ''}:${scope.ageId || ''}:${scope.groupId || ''}:${scope.unitId || ''}:${filter}:${search}:${sortBy}:${weekSort?.weekKey || ''}:${hFilter.age}:${hFilter.group}:${hFilter.unit}`;
  const pagination = usePagination(filteredRows, 50, ssResetKey);

  const toggleWeekSort = (weekKey: string) => {
    setWeekSort((prev) => {
      if (!prev || prev.weekKey !== weekKey) return { weekKey, dir: 'desc' };
      if (prev.dir === 'desc') return { weekKey, dir: 'asc' };
      return null;
    });
  };

  const toggleHistSort = (asc: SortBy, desc: SortBy) => {
    setWeekSort(null);
    setSortBy((prev) => (prev === desc ? asc : desc));
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allSelected =
    filteredRows.length > 0 && filteredRows.every((r) => selectedIds.has(r.member.id));

  const toggleSelectAll = () => {
    if (allSelected) setSelectedIds(new Set());
    else setSelectedIds(new Set(filteredRows.map((r) => r.member.id)));
  };

  const totals = useMemo(() => {
    const perWeek = weeks.map((w) =>
      filteredRows.reduce((sum, r) => sum + (r.record?.sabbathSchool?.[w.weekKey] ? 1 : 0), 0)
    );
    let c0 = 0;
    let c1 = 0;
    let c2 = 0;
    let c3 = 0;
    let c4p = 0;
    let sumThis = 0;
    let sumLast = 0;
    let sumTwo = 0;
    let sumThree = 0;
    filteredRows.forEach((r) => {
      if (r.total === 0) c0 += 1;
      else if (r.total === 1) c1 += 1;
      else if (r.total === 2) c2 += 1;
      else if (r.total === 3) c3 += 1;
      else c4p += 1;
      sumThis += r.total;
      sumLast += r.lastTotal;
      sumTwo += r.twoTotal;
      sumThree += r.threeTotal;
    });
    return { perWeek, c0, c1, c2, c3, c4p, sumThis, sumLast, sumTwo, sumThree };
  }, [weeks, filteredRows]);

  const handleToggle = async (member: Member, week: WeekSchedule, current: boolean) => {
    if (!careUser || !week.saturdayDate) return;
    if (!getDateEditStatus(week.saturdayDate, careUser, globalInputRule).allowed) return;
    const key = `${member.id}_${week.weekKey}`;
    setBusyKey(key);
    try {
      await toggleSabbathSchoolWeek(monthKey, member, week.weekKey, !current, careUser);
    } finally {
      setBusyKey(null);
    }
  };

  const weekBgPalette = [
    'bg-pink-50 border-pink-100',
    'bg-violet-50 border-violet-100',
    'bg-sky-50 border-sky-100',
    'bg-emerald-50 border-emerald-100',
    'bg-amber-50 border-amber-100',
  ];

  const weekHeaderPalette = [
    'bg-pink-500 text-white',
    'bg-violet-500 text-white',
    'bg-sky-500 text-white',
    'bg-emerald-500 text-white',
    'bg-amber-500 text-white',
  ];

  const focusRows = useMemo<CategoryFocusMemberRow[]>(
    () =>
      rows.map((r) => ({
        member: r.member,
        value: r.total,
        displayBadge: `${r.total}W`,
        lastValue: r.lastTotal,
        lastDisplay: `Last: ${r.lastTotal}W`,
      })),
    [rows]
  );

  const scopedTargetCount = useMemo(
    () => rows.reduce((sum, r) => sum + (targetsByMember[r.member.id] ? 1 : 0), 0),
    [rows, targetsByMember]
  );

  return (
    <div className="space-y-2.5">
      <CategoryModeBar
        category="sabbath_school"
        subView={subView}
        onSubViewChange={setSubView}
        focusBucket={focusBucket}
        onFocusBucketChange={setFocusBucket}
        targetCount={scopedTargetCount}
      />
      {subView === 'focus' ? (
        <CategoryFocusPanel
          category="sabbath_school"
          monthKey={monthKey}
          rows={focusRows}
          fullHierarchy={fullHierarchy}
          careUser={careUser}
          targetsByMember={targetsByMember}
          bucket={focusBucket}
          onBucketChange={setFocusBucket}
          onOpenTargetView={() => setSubView('target')}
        />
      ) : subView === 'target' ? (
        <CategoryTargetPanel
          category="sabbath_school"
          monthKey={monthKey}
          rows={focusRows}
          fullHierarchy={fullHierarchy}
          careUser={careUser}
          targetsByMember={targetsByMember}
          requestedPeriodFilter={requestedSubView?.targetPeriodFilter}
          requestedPeriodTs={requestedSubView?.ts}
        />
      ) : (
        <>
      {/* Compact Single-Line KPI Summary Strip */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`px-2.5 py-1 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
            filter === 'all'
              ? 'bg-indigo-950 text-amber-200 border-amber-400 shadow-xs'
              : 'bg-white text-indigo-950 border-purple-200 hover:border-amber-400'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Members</span>
          <span className="tabular-nums font-black">{filteredRows.length}</span>
        </button>

        {[
          { id: '1w' as SSFilter, label: '1W', count: totals.c1, active: 'bg-amber-500 text-white border-amber-600', idle: 'bg-amber-50 text-amber-900 border-amber-400' },
          { id: '2w' as SSFilter, label: '2W', count: totals.c2, active: 'bg-sky-500 text-white border-sky-600', idle: 'bg-sky-50 text-sky-900 border-sky-400' },
          { id: '3w' as SSFilter, label: '3W', count: totals.c3, active: 'bg-violet-600 text-white border-violet-700', idle: 'bg-violet-50 text-violet-900 border-violet-400' },
          { id: '4w_plus' as SSFilter, label: '4W+', count: totals.c4p, active: 'bg-emerald-600 text-white border-emerald-700', idle: 'bg-emerald-50 text-emerald-900 border-emerald-400' },
          { id: '0w' as SSFilter, label: '0W', count: totals.c0, active: 'bg-rose-600 text-white border-rose-700', idle: 'bg-rose-50 text-rose-800 border-rose-400' },
        ].map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setFilter((prev) => (prev === chip.id ? 'all' : chip.id))}
            className={`px-2.5 py-1 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
              filter === chip.id ? `${chip.active} shadow-xs` : `${chip.idle} hover:brightness-95`
            }`}
          >
            <span>{chip.label}</span>
            <span className="tabular-nums font-black">{chip.count}</span>
          </button>
        ))}

        <div className="ml-auto">
          <LeaderInputAccessBadge rule={effectiveInputRule} isAdmin={isAdmin} />
        </div>
      </div>

      {/* Compact Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <CompactSearch
          value={search}
          onChange={setSearch}
          placeholder="Search name / Life No..."
        />

        <div className="flex items-center gap-1">
          <Filter className="w-3.5 h-3.5 text-slate-500 hidden sm:block" />
          <CuteSelect
            value={filter}
            onChange={(v) => setFilter(v as SSFilter)}
            tone="pink"
            size="xs"
            options={[
              { value: 'all', label: 'All Status' },
              { value: '1w', label: '1W Only' },
              { value: '2w', label: '2W Only' },
              { value: '3w', label: '3W Only' },
              { value: '4w_plus', label: '4W+ Only' },
              { value: '0w', label: '0W Only' },
            ]}
          />
        </div>

        <CuteSelect
          value={sortBy}
          onChange={(v) => {
            setWeekSort(null);
            setSortBy(v as SortBy);
          }}
          tone="violet"
          size="xs"
          options={[
            { value: 'format', label: 'Format Order' },
            { value: 'name_asc', label: 'Name A→Z' },
            { value: 'name_desc', label: 'Name Z→A' },
            { value: 'total_desc', label: 'High → Low' },
            { value: 'total_asc', label: 'Low → High' },
          ]}
        />

        <button
          type="button"
          onClick={toggleSelectAll}
          className="px-2 py-1 rounded-xl border border-purple-200 bg-white hover:bg-purple-50 text-[11px] font-extrabold text-indigo-950 cursor-pointer"
        >
          {allSelected ? 'Clear Sel' : 'Select All'}
        </button>

        <HierarchyFilterBar
          value={hFilter}
          onChange={setHFilter}
          options={hFilterOptions}
          selectedCount={selectedIds.size}
          allSelected={allSelected}
          onToggleSelectAll={toggleSelectAll}
          onClearSelection={() => setSelectedIds(new Set())}
        />

        <div className="ml-auto">
          <ViewModeBar value={viewMode} onChange={setViewMode} />
        </div>
      </div>

      {/* Pagination Top */}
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

      {/* VIEW 1: TABLE VIEW */}
      {viewMode === 'table' && (() => {
        const pinnedMetas = SS_EXTRA_COLS.filter((c) => pinnedCols.includes(c.key));
        const unpinnedMetas = SS_EXTRA_COLS.filter((c) => !pinnedCols.includes(c.key));
        const pinnedLeftMap: Partial<Record<SSExtraColKey, number>> = {};
        let runningLeft = SS_MEMBER_COL_W;
        pinnedMetas.forEach((m) => {
          pinnedLeftMap[m.key] = runningLeft;
          runningLeft += m.width;
        });
        const lastPinnedKey = pinnedMetas.length > 0 ? pinnedMetas[pinnedMetas.length - 1].key : null;

        const renderExtraTh = (meta: SSExtraColMeta, isPinned: boolean) => {
          const isLastPinned = isPinned && lastPinnedKey === meta.key;
          const sortPair: [SortBy, SortBy] =
            meta.key === 'thisMonth'
              ? ['total_asc', 'total_desc']
              : meta.key === 'lastMonth'
              ? ['last_asc', 'last_desc']
              : meta.key === 'twoMonths'
              ? ['two_asc', 'two_desc']
              : meta.key === 'threeMonths'
              ? ['three_asc', 'three_desc']
              : ['status_asc', 'status_desc'];
          const activeDir =
            sortBy === sortPair[1] ? 'desc' : sortBy === sortPair[0] ? 'asc' : null;
          return (
            <th
              key={meta.key}
              rowSpan={2}
              style={{
                width: `${meta.width}px`,
                minWidth: `${meta.width}px`,
                maxWidth: `${meta.width}px`,
                ...(isPinned ? { left: `${pinnedLeftMap[meta.key]}px` } : {}),
              }}
              className={`${isPinned ? 'sticky z-30' : ''} px-1.5 py-2 text-center font-extrabold ${meta.headerCls} border-b border-l border-purple-200 ${
                isLastPinned ? 'sticky-col-shadow border-r-2 border-r-amber-400' : ''
              }`}
            >
              <div className="flex flex-col items-center justify-center gap-1">
                <button
                  type="button"
                  onClick={() => togglePinCol(meta.key)}
                  title={isPinned ? `Unpin ${meta.label}` : `Pin ${meta.label} to left`}
                  className={`p-0.5 rounded-md border cursor-pointer transition-all ${
                    isPinned
                      ? 'bg-amber-400 border-amber-500 text-indigo-950'
                      : 'bg-white/70 border-purple-200 text-slate-600 hover:bg-amber-100'
                  }`}
                >
                  {isPinned ? <PinOff className="w-2.5 h-2.5" /> : <Pin className="w-2.5 h-2.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => toggleHistSort(sortPair[0], sortPair[1])}
                  title={`Click to sort by ${meta.label}`}
                  className="inline-flex flex-col items-center justify-center gap-0.5 leading-tight cursor-pointer hover:opacity-80 select-none"
                >
                  <span>{meta.label}</span>
                  {activeDir === 'desc' ? (
                    <ArrowDown className="w-2.5 h-2.5" />
                  ) : activeDir === 'asc' ? (
                    <ArrowUp className="w-2.5 h-2.5" />
                  ) : (
                    <ArrowUpDown className="w-2.5 h-2.5 opacity-45" />
                  )}
                </button>
              </div>
            </th>
          );
        };

        const renderExtraTd = (
          meta: SSExtraColMeta,
          row: (typeof rows)[number],
          isPinned: boolean
        ) => {
          const isLastPinned = isPinned && lastPinnedKey === meta.key;
          const tdBase = `${isPinned ? 'sticky z-20 bg-white' : ''} px-1.5 py-2 text-center border-l border-purple-100 ${
            isLastPinned ? 'sticky-col-shadow border-r-2 border-r-amber-400' : ''
          }`;
          const style: React.CSSProperties = {
            width: `${meta.width}px`,
            minWidth: `${meta.width}px`,
            maxWidth: `${meta.width}px`,
            ...(isPinned ? { left: `${pinnedLeftMap[meta.key]}px` } : {}),
          };

          if (meta.key === 'thisMonth') {
            return (
              <td key={meta.key} style={style} className={`${tdBase} font-extrabold text-sm text-violet-800 tabular-nums`}>
                {row.total}
              </td>
            );
          }
          if (meta.key === 'lastMonth') {
            return (
              <td key={meta.key} style={style} className={`${tdBase} font-extrabold text-xs text-indigo-800 tabular-nums`}>
                {row.lastTotal}
              </td>
            );
          }
          if (meta.key === 'twoMonths') {
            return (
              <td key={meta.key} style={style} className={`${tdBase} font-extrabold text-xs text-sky-800 tabular-nums`}>
                {row.twoTotal}
              </td>
            );
          }
          if (meta.key === 'threeMonths') {
            return (
              <td key={meta.key} style={style} className={`${tdBase} font-extrabold text-xs text-slate-700 tabular-nums`}>
                {row.threeTotal}
              </td>
            );
          }
          const badge = getStatusBadgeStyle(row.total);
          return (
            <td key={meta.key} style={style} className={tdBase}>
              <span
                className={`inline-flex items-center justify-center min-w-[40px] px-2 py-0.5 rounded-full border-2 text-[11px] font-extrabold tabular-nums ${badge.cls}`}
              >
                {badge.label}
              </span>
            </td>
          );
        };

        const renderExtraTf = (meta: SSExtraColMeta, isPinned: boolean) => {
          const isLastPinned = isPinned && lastPinnedKey === meta.key;
          const cls = `${isPinned ? 'sticky z-20' : ''} px-1.5 py-2 text-center whitespace-nowrap border-l border-purple-200 ${
            isLastPinned ? 'sticky-col-shadow border-r-2 border-r-amber-400' : ''
          }`;
          const style: React.CSSProperties = {
            width: `${meta.width}px`,
            minWidth: `${meta.width}px`,
            maxWidth: `${meta.width}px`,
            ...(isPinned ? { left: `${pinnedLeftMap[meta.key]}px` } : {}),
          };

          if (meta.key === 'thisMonth') {
            return <td key={meta.key} style={style} className={`${cls} bg-violet-100 text-violet-900 font-black tabular-nums`}>{totals.sumThis}</td>;
          }
          if (meta.key === 'lastMonth') {
            return <td key={meta.key} style={style} className={`${cls} bg-indigo-100 text-indigo-900 font-extrabold tabular-nums`}>{totals.sumLast}</td>;
          }
          if (meta.key === 'twoMonths') {
            return <td key={meta.key} style={style} className={`${cls} bg-sky-100 text-sky-900 font-extrabold tabular-nums`}>{totals.sumTwo}</td>;
          }
          if (meta.key === 'threeMonths') {
            return <td key={meta.key} style={style} className={`${cls} bg-slate-200 text-slate-900 font-extrabold tabular-nums`}>{totals.sumThree}</td>;
          }
          return (
            <td key={meta.key} style={style} className={`${cls} bg-pink-100 text-[10px] font-extrabold`}>
              <span className="text-amber-800">{totals.c1}</span>
              <span className="text-slate-400 mx-0.5">/</span>
              <span className="text-sky-800">{totals.c2}</span>
              <span className="text-slate-400 mx-0.5">/</span>
              <span className="text-violet-800">{totals.c3}</span>
              <span className="text-slate-400 mx-0.5">/</span>
              <span className="text-emerald-800">{totals.c4p}</span>
            </td>
          );
        };

        return (
          <div className="rounded-3xl bg-white border border-purple-100 shadow-sm overflow-x-clip">
            <StickyTableScroll>
              <table className="w-full border-collapse text-xs">
                <thead>
                  {/* Row 1: Week Labels */}
                  <tr>
                    <th
                      rowSpan={2}
                      style={{
                        width: `${SS_MEMBER_COL_W}px`,
                        minWidth: `${SS_MEMBER_COL_W}px`,
                        maxWidth: `${SS_MEMBER_COL_W}px`,
                      }}
                      className={`sticky left-0 z-30 bg-white px-3 py-3 text-left font-extrabold text-slate-800 border-b border-r border-purple-100 ${
                        lastPinnedKey ? '' : 'sticky-col-shadow'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <BookMarked className="w-4 h-4 text-violet-600 shrink-0" />
                        Member
                      </div>
                    </th>
                    {pinnedMetas.map((m) => renderExtraTh(m, true))}
                    {weeks.map((w, idx) => (
                      <th
                        key={w.weekKey}
                        className={`px-3 py-2 text-center font-extrabold tracking-wide border-r border-white/40 whitespace-nowrap ${
                          weekHeaderPalette[idx % weekHeaderPalette.length]
                        }`}
                      >
                        {w.label}
                      </th>
                    ))}
                    {unpinnedMetas.map((m) => renderExtraTh(m, false))}
                  </tr>

                  {/* Row 2: Weekly Dates (no "Saturday" word, clickable sort!) */}
                  <tr>
                    {weeks.map((w, idx) => {
                      const bg = weekBgPalette[idx % weekBgPalette.length];
                      const activeDir = weekSort?.weekKey === w.weekKey ? weekSort.dir : null;
                      return (
                        <th
                          key={`${w.weekKey}-date`}
                          onClick={() => toggleWeekSort(w.weekKey)}
                          title={`Click to sort by ${w.saturdayDisplay}`}
                          className={`px-2 py-1.5 text-center text-[11px] font-extrabold text-slate-700 border-b border-r whitespace-nowrap cursor-pointer hover:brightness-95 select-none ${bg}`}
                        >
                          <span className="inline-flex items-center justify-center gap-1">
                            {w.saturdayDisplay}
                            {activeDir === 'desc' && <ArrowDown className="w-2.5 h-2.5" />}
                            {activeDir === 'asc' && <ArrowUp className="w-2.5 h-2.5" />}
                          </span>
                        </th>
                      );
                    })}
                  </tr>
                </thead>

                <tbody>
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={weeks.length + SS_EXTRA_COLS.length + 1}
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
                          className="hover:bg-violet-50/40 border-b border-purple-50"
                        >
                          <td
                            style={{
                              width: `${SS_MEMBER_COL_W}px`,
                              minWidth: `${SS_MEMBER_COL_W}px`,
                              maxWidth: `${SS_MEMBER_COL_W}px`,
                            }}
                            className={`sticky left-0 z-20 bg-white px-2.5 py-2.5 border-r border-purple-100 ${
                              lastPinnedKey ? '' : 'sticky-col-shadow'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => toggleSelect(member.id)}
                                title={
                                  selectedIds.has(member.id)
                                    ? 'Selected (click to unselect)'
                                    : 'Click to select'
                                }
                                className={`min-w-[22px] h-5 px-1 rounded-md text-[10px] font-extrabold tabular-nums flex items-center justify-center shrink-0 cursor-pointer border ${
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

                          {weeks.map((w, idx) => {
                            const checked = Boolean(record?.sabbathSchool?.[w.weekKey]);
                            const busy = busyKey === `${member.id}_${w.weekKey}`;
                            const dateSt = w.saturdayDate
                              ? getDateEditStatus(w.saturdayDate, careUser, globalInputRule)
                              : { allowed: false, reason: 'No date' };
                            const bg = weekBgPalette[idx % weekBgPalette.length];
                            return (
                              <td
                                key={w.weekKey}
                                className={`px-2 py-2 text-center border-r border-purple-100 ${bg}`}
                              >
                                <button
                                  type="button"
                                  disabled={busy || !dateSt.allowed}
                                  title={
                                    !dateSt.allowed
                                      ? dateSt.reason
                                      : checked
                                      ? `${w.saturdayDisplay} · Checked (click to uncheck)`
                                      : `Click to check ${w.saturdayDisplay}`
                                  }
                                  onClick={() => dateSt.allowed && handleToggle(member, w, checked)}
                                  className={`w-7 h-7 rounded-xl border-2 flex items-center justify-center mx-auto transition-transform ${
                                    !dateSt.allowed
                                      ? 'opacity-40 cursor-not-allowed'
                                      : 'cursor-pointer active:scale-95'
                                  } ${
                                    checked
                                      ? 'bg-gradient-to-br from-emerald-500 to-teal-600 border-emerald-600 text-white shadow-xs'
                                      : !dateSt.allowed
                                      ? 'bg-slate-100 border-slate-300'
                                      : 'bg-white border-slate-400 hover:border-violet-500'
                                  } ${busy ? 'opacity-50' : ''}`}
                                >
                                  {checked && <Check className="w-4 h-4 stroke-[3]" />}
                                </button>
                              </td>
                            );
                          })}

                          {unpinnedMetas.map((m) => renderExtraTd(m, row, false))}
                        </tr>
                      );
                    })
                  )}
                </tbody>

                {filteredRows.length > 0 && (
                  <tfoot>
                    <tr className="bg-purple-50 border-t-2 border-purple-200 font-extrabold text-indigo-950">
                      <td
                        style={{
                          width: `${SS_MEMBER_COL_W}px`,
                          minWidth: `${SS_MEMBER_COL_W}px`,
                          maxWidth: `${SS_MEMBER_COL_W}px`,
                        }}
                        className={`sticky left-0 z-20 bg-purple-50 px-3 py-2.5 border-r border-purple-200 ${
                          lastPinnedKey ? '' : 'sticky-col-shadow'
                        }`}
                      >
                        Total ({filteredRows.length})
                      </td>
                      {pinnedMetas.map((m) => renderExtraTf(m, true))}
                      {totals.perWeek.map((cnt, idx) => (
                        <td
                          key={weeks[idx].weekKey}
                          className="px-2 py-2.5 text-center border-r border-purple-200 text-emerald-700 font-black tabular-nums"
                        >
                          {cnt}
                        </td>
                      ))}
                      {unpinnedMetas.map((m) => renderExtraTf(m, false))}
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
          {pagination.pageItems.map(({ member, record, total }) => {
            const badge = getStatusBadgeStyle(total);
            return (
              <div key={member.id} className="care-card rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => emitOpenMemberProfile(member)}
                      className="text-sm font-extrabold text-slate-800 hover:text-violet-700 hover:underline text-left truncate block cursor-pointer"
                    >
                      {member.name}
                    </button>
                    <p className="text-[11px] font-semibold text-violet-500 truncate">
                      {getHierarchyIndex(fullHierarchy).units.get(member.unitId)?.name || ''}
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full border-2 text-[11px] font-extrabold tabular-nums ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-1.5">
                  {weeks.map((w) => {
                    const checked = Boolean(record?.sabbathSchool?.[w.weekKey]);
                    const dateSt = w.saturdayDate
                      ? getDateEditStatus(w.saturdayDate, careUser, globalInputRule)
                      : { allowed: false, reason: 'No date' };
                    return (
                      <button
                        key={w.weekKey}
                        type="button"
                        disabled={!dateSt.allowed}
                        title={!dateSt.allowed ? dateSt.reason : w.saturdayDisplay}
                        onClick={() => dateSt.allowed && handleToggle(member, w, checked)}
                        className={`flex-1 py-2 rounded-xl border-2 text-[10px] font-extrabold transition-transform ${
                          !dateSt.allowed
                            ? 'opacity-40 cursor-not-allowed'
                            : 'cursor-pointer active:scale-95'
                        } ${
                          checked
                            ? 'bg-emerald-500 border-emerald-600 text-white shadow-xs'
                            : 'bg-white border-slate-300 text-slate-600 hover:border-violet-400'
                        }`}
                      >
                        {w.saturdayDisplay}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW 3: LIST VIEW */}
      {viewMode === 'list' && (
        <div className="care-card rounded-3xl divide-y divide-purple-50 overflow-hidden">
          {pagination.pageItems.map(({ member, total }) => {
            const badge = getStatusBadgeStyle(total);
            return (
              <div
                key={member.id}
                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-violet-50/40"
              >
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => emitOpenMemberProfile(member)}
                    className="font-extrabold text-sm text-slate-800 hover:text-violet-700 hover:underline truncate block cursor-pointer"
                  >
                    {member.name}
                  </button>
                  <MemberHierarchyBadges member={member} hierarchy={fullHierarchy} />
                </div>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full border-2 text-xs font-extrabold tabular-nums shrink-0 ${badge.cls}`}
                >
                  {badge.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* VIEW 4: SUMMARY VIEW */}
      {viewMode === 'summary' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {[
            { label: '0W', count: totals.c0, cls: 'bg-rose-50 border-rose-400 text-rose-800' },
            { label: '1W', count: totals.c1, cls: 'bg-amber-50 border-amber-500 text-amber-900' },
            { label: '2W', count: totals.c2, cls: 'bg-sky-50 border-sky-500 text-sky-900' },
            { label: '3W', count: totals.c3, cls: 'bg-violet-50 border-violet-500 text-violet-900' },
            { label: '4W+', count: totals.c4p, cls: 'bg-emerald-50 border-emerald-500 text-emerald-900' },
          ].map((card) => (
            <div key={card.label} className={`rounded-2xl border-2 p-4 text-center ${card.cls}`}>
              <p className="text-xs font-extrabold uppercase tracking-wider">{card.label}</p>
              <p className="text-3xl font-black tabular-nums mt-1">{card.count}</p>
              <p className="text-[11px] font-bold opacity-80 mt-0.5">
                {filteredRows.length > 0
                  ? `${Math.round((card.count / filteredRows.length) * 100)}%`
                  : '0%'}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Pagination Bottom */}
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
        </>
      )}
    </div>
  );
};
