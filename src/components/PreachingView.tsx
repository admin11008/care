import React, { useEffect, useMemo, useState } from 'react';
import { useCare } from '../context/CareContext';
import { togglePreachingSlot } from '../services/careService';
import type { CategorySubView, CategorySubViewRequest, Member } from '../types/care';
import {
  CategoryFocusPanel,
  CategoryModeBar,
  CategoryTargetPanel,
  useCategoryTargets,
  type CategoryFocusMemberRow,
} from './CategoryFocusTarget';
import {
  computeMemberStats,
  getDaysInMonth,
  getMonthWeeks,
  parseMonthKey,
} from '../utils/calendar';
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
import { PreachingCodePicker } from './PreachingCodePicker';
import {
  buildPreachingBreakdown,
  CodeBreakdownCard,
} from './CodeBreakdownPanel';
import { getPreachingCodeMeta, type PreachingSlotValue } from '../utils/preachingCodes';
import {
  ArrowUpDown,
  Check,
  Filter,
  Megaphone,
  Moon,
  Pin,
  PinOff,
  Sun,
  Sunset,
} from 'lucide-react';
import { CompactSearch } from './CompactSearch';

interface PreachingViewProps {
  scope: ScopeSelection;
  requestedSubView?: CategorySubViewRequest | null;
}

type PreachingFilter = 'all' | '0' | '1-4' | '5-8' | '9-12' | '12+';
type SortBy = 'format' | 'name_asc' | 'name_desc' | 'days_desc' | 'sessions_desc';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

// Subtle light tints cycling per column so users never lose track of dates
const COL_TINTS = [
  'bg-sky-50/40',
  'bg-white',
  'bg-violet-50/35',
  'bg-white',
  'bg-pink-50/35',
  'bg-amber-50/45',
  'bg-emerald-50/40',
];

export const PreachingView: React.FC<PreachingViewProps> = ({ scope, requestedSubView }) => {
  const {
    careUser,
    monthKey,
    scopedHierarchy,
    fullHierarchy,
    recordsByMember,
    prevRecordsByMember,
    globalInputRule,
    effectiveInputRule,
  } = useCare();
  const isAdmin = careUser?.role === 'admin';
  const tagsVisible = useHierarchyTagsVisible();
  const [subView, setSubView] = useState<CategorySubView>(requestedSubView?.view || 'input');
  const [focusBucket, setFocusBucket] = useState<string>(requestedSubView?.focusBucket || '1_4');
  const targetsByMember = useCategoryTargets('preaching', monthKey, careUser);

  useEffect(() => {
    if (!requestedSubView) return;
    setSubView(requestedSubView.view);
    if (requestedSubView.focusBucket) setFocusBucket(requestedSubView.focusBucket);
  }, [requestedSubView?.ts, requestedSubView?.view, requestedSubView?.focusBucket]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PreachingFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('format');
  const [miniFilter, setMiniFilter] = useState<MiniHierarchyFilter>(EMPTY_MINI_FILTER);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [pinSession, setPinSession] = useState<boolean>(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [pickerState, setPickerState] = useState<{
    member: Member;
    day: number;
    slot: 'M' | 'A' | 'E';
    slotLabel: string;
    currentValue: PreachingSlotValue;
    anchorRect: DOMRect | null;
  } | null>(null);

  const daysInMonth = useMemo(() => getDaysInMonth(monthKey), [monthKey]);
  const weeks = useMemo(() => getMonthWeeks(monthKey), [monthKey]);
  const { year, monthIndex } = useMemo(() => parseMonthKey(monthKey), [monthKey]);

  const dayColumns = useMemo(() => {
    return Array.from({ length: daysInMonth }, (_, i) => {
      const day = i + 1;
      const dow = new Date(year, monthIndex, day).getDay();
      return {
        day,
        letter: DAY_LETTERS[dow],
        isWeekend: dow === 0 || dow === 6,
        tint: COL_TINTS[dow],
      };
    });
  }, [daysInMonth, year, monthIndex]);

  const scopedMembers = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

  const filterOptions = useMemo(() => {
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

  const rows = useMemo(() => {
    let list = scopedMembers.map((member) => {
      const record = recordsByMember[member.id];
      const stats = computeMemberStats(record, weeks, daysInMonth);
      return { member, record, stats };
    });

    if (search.trim()) {
      list = list.filter(({ member }) => memberMatchesSearch(member, search, fullHierarchy));
    }

    if (miniFilter.age || miniFilter.group || miniFilter.unit) {
      list = list.filter(({ member }) => {
        const f = getMemberHierarchyFields(member, fullHierarchy);
        if (miniFilter.age && f.age !== miniFilter.age) return false;
        if (miniFilter.group && stripPrefixNum(f.group) !== miniFilter.group) return false;
        if (miniFilter.unit && stripPrefixNum(f.unit) !== miniFilter.unit) return false;
        return true;
      });
    }

    if (filter === '0') list = list.filter((r) => r.stats.preachingTotalDays === 0);
    if (filter === '1-4')
      list = list.filter((r) => r.stats.preachingTotalDays >= 1 && r.stats.preachingTotalDays <= 4);
    if (filter === '5-8')
      list = list.filter((r) => r.stats.preachingTotalDays >= 5 && r.stats.preachingTotalDays <= 8);
    if (filter === '9-12')
      list = list.filter((r) => r.stats.preachingTotalDays >= 9 && r.stats.preachingTotalDays <= 12);
    if (filter === '12+') list = list.filter((r) => r.stats.preachingTotalDays > 12);

    if (sortBy === 'format') return list;
    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return a.member.name.localeCompare(b.member.name);
      if (sortBy === 'name_desc') return b.member.name.localeCompare(a.member.name);
      if (sortBy === 'days_desc') return b.stats.preachingTotalDays - a.stats.preachingTotalDays;
      return b.stats.preachingTotalSessions - a.stats.preachingTotalSessions;
    });
  }, [scopedMembers, recordsByMember, weeks, daysInMonth, search, filter, sortBy, miniFilter, fullHierarchy]);

  const preachResetKey = `${scope.projectId}|${scope.areaId}|${scope.ageId}|${scope.groupId}|${scope.unitId}|${search}|${filter}|${sortBy}|${miniFilter.age}|${miniFilter.group}|${miniFilter.unit}`;
  const pagination = usePagination(rows, 25, preachResetKey);

  const allSelected = rows.length > 0 && rows.every((r) => selectedIds.has(r.member.id));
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
    else setSelectedIds(new Set(rows.map((r) => r.member.id)));
  };

  const totals = useMemo(() => {
    let m = 0;
    let a = 0;
    let e = 0;
    let days = 0;
    let p0 = 0;
    let p1_4 = 0;
    let p5_8 = 0;
    let p9_12 = 0;
    let p12 = 0;
    rows.forEach(({ stats }) => {
      m += stats.preachingMorning;
      a += stats.preachingAfternoon;
      e += stats.preachingEvening;
      days += stats.preachingTotalDays;
      const d = stats.preachingTotalDays;
      if (d === 0) p0 += 1;
      else if (d <= 4) p1_4 += 1;
      else if (d <= 8) p5_8 += 1;
      else if (d <= 12) p9_12 += 1;
      else p12 += 1;
    });
    return { m, a, e, days, p0, p1_4, p5_8, p9_12, p12 };
  }, [rows]);

  const codeBreakdown = useMemo(() => buildPreachingBreakdown(rows), [rows]);

  const handleSetCode = async (
    member: Member,
    day: number,
    slot: 'M' | 'A' | 'E',
    nextCode: number | null
  ) => {
    if (!careUser) return;
    const dayIso = `${monthKey}-${String(day).padStart(2, '0')}`;
    if (!getDateEditStatus(dayIso, careUser, globalInputRule).allowed) return;
    const key = `${member.id}_${day}_${slot}`;
    setBusyKey(key);
    try {
      await togglePreachingSlot(monthKey, member, day, slot, nextCode, careUser);
    } finally {
      setBusyKey(null);
    }
  };

  const openPicker = (
    e: React.MouseEvent<HTMLButtonElement>,
    member: Member,
    day: number,
    slot: 'M' | 'A' | 'E',
    currentValue: PreachingSlotValue
  ) => {
    const dayIso = `${monthKey}-${String(day).padStart(2, '0')}`;
    if (!getDateEditStatus(dayIso, careUser, globalInputRule).allowed) return;
    const slotFull = slot === 'M' ? 'Morning' : slot === 'A' ? 'Afternoon' : 'Evening';
    setPickerState({
      member,
      day,
      slot,
      slotLabel: `Day ${day} · ${slotFull}`,
      currentValue,
      anchorRect: e.currentTarget.getBoundingClientRect(),
    });
  };

  const focusRows = useMemo<CategoryFocusMemberRow[]>(
    () =>
      scopedMembers.map((member) => {
        const stats = computeMemberStats(recordsByMember[member.id], weeks, daysInMonth);
        const prevStats = computeMemberStats(prevRecordsByMember[member.id], weeks, daysInMonth);
        return {
          member,
          value: stats.preachingTotalDays,
          lastValue: prevStats.preachingTotalDays,
          lastDisplay: `Last: ${prevStats.preachingTotalDays}d`,
          displayBadge: `${stats.preachingTotalDays}d`,
        };
      }),
    [scopedMembers, recordsByMember, prevRecordsByMember, weeks, daysInMonth]
  );

  const scopedTargetCount = useMemo(
    () => scopedMembers.reduce((sum, m) => sum + (targetsByMember[m.id] ? 1 : 0), 0),
    [scopedMembers, targetsByMember]
  );

  return (
    <div className="space-y-2">
      <CategoryModeBar
        category="preaching"
        subView={subView}
        onSubViewChange={setSubView}
        focusBucket={focusBucket}
        onFocusBucketChange={setFocusBucket}
        targetCount={scopedTargetCount}
      />
      {subView === 'focus' ? (
        <CategoryFocusPanel
          category="preaching"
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
          category="preaching"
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
      {/* Ultra-compact KPI Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <LeaderInputAccessBadge rule={effectiveInputRule} isAdmin={isAdmin} />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-amber-400">
          <Sun className="w-3 h-3 text-amber-500" />
          <span className="text-[10px] font-bold text-slate-500 uppercase">M</span>
          <span className="text-sm font-black text-amber-600 tabular-nums">{totals.m}</span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-sky-500">
          <Sunset className="w-3 h-3 text-sky-500" />
          <span className="text-[10px] font-bold text-slate-500 uppercase">A</span>
          <span className="text-sm font-black text-sky-600 tabular-nums">{totals.a}</span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-violet-500">
          <Moon className="w-3 h-3 text-violet-500" />
          <span className="text-[10px] font-bold text-slate-500 uppercase">E</span>
          <span className="text-sm font-black text-violet-600 tabular-nums">{totals.e}</span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-pink-500">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Days</span>
          <span className="text-sm font-black text-pink-600 tabular-nums">{totals.days}</span>
        </div>
      </div>

      {/* Compact Controls & View Switcher */}
      <div className="care-card rounded-xl px-2 py-1.5 flex flex-col lg:flex-row lg:items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 flex-1">
          <CompactSearch value={search} onChange={setSearch} focusRingClass="focus:border-sky-400" />
          <div className="flex items-center gap-1">
            <Filter className="w-3 h-3 text-sky-500 hidden sm:block" />
            <CuteSelect
              value={filter}
              onChange={(v) => setFilter(v as PreachingFilter)}
              tone="sky"
              size="xs"
              menuTitle="Preaching Filter"
              options={[
                { value: 'all', label: 'All Preaching' },
                { value: '0', label: 'Preaching 0' },
                { value: '1-4', label: 'Preaching 1~4' },
                { value: '5-8', label: 'Preaching 5~8' },
                { value: '9-12', label: 'Preaching 9~12' },
                { value: '12+', label: 'Preaching 12+' },
              ]}
            />
          </div>
          <div className="flex items-center gap-1">
            <ArrowUpDown className="w-3 h-3 text-violet-500" />
            <CuteSelect
              value={sortBy}
              onChange={(v) => setSortBy(v as SortBy)}
              tone="violet"
              size="xs"
              menuTitle="Sort Members"
              options={[
                { value: 'format', label: 'Format Order' },
                { value: 'name_asc', label: 'Name A → Z' },
                { value: 'name_desc', label: 'Name Z → A' },
                { value: 'days_desc', label: 'Most Days' },
                { value: 'sessions_desc', label: 'Most Sessions' },
              ]}
            />
          </div>
          <HierarchyFilterBar
            value={miniFilter}
            onChange={setMiniFilter}
            options={filterOptions}
            selectedCount={selectedIds.size}
            allSelected={allSelected}
            onToggleSelectAll={toggleSelectAll}
            onClearSelection={() => setSelectedIds(new Set())}
          />
        </div>

        <div className="flex items-center justify-between lg:justify-end gap-2">
          {viewMode === 'table' && (
            <button
              type="button"
              onClick={() => setPinSession((p) => !p)}
              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border flex items-center gap-1 transition-all cursor-pointer ${
                pinSession
                  ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                  : 'bg-white border-slate-200 text-slate-500 hover:border-indigo-200'
              }`}
              title="Pin or unpin M/A/E column while scrolling dates"
            >
              {pinSession ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
              {pinSession ? 'M/A/E Pinned' : 'Pin M/A/E'}
            </button>
          )}
          <ViewModeBar value={viewMode} onChange={setViewMode} />
        </div>
      </div>

      {/* VIEW 1: TABLE VIEW */}
      {viewMode === 'table' && (
        <div className="rounded-3xl bg-white border border-purple-100 shadow-sm overflow-x-clip">
          <StickyTableScroll>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-gradient-to-r from-indigo-950 via-blue-950 to-purple-950 text-amber-50 border-b-2 border-amber-400/70">
                  <th className="sticky left-0 z-30 bg-indigo-950 px-3 py-3 text-left font-extrabold w-[124px] min-w-[124px] max-w-[124px] border-r border-amber-300/30 sticky-col-shadow">
                    <div className="flex items-center gap-1.5">
                      <Megaphone className="w-3.5 h-3.5 shrink-0 text-amber-300" />
                      Member
                    </div>
                  </th>
                  <th
                    className={`${
                      pinSession ? 'sticky left-[124px] z-30 sticky-col-shadow' : ''
                    } bg-purple-950 px-1.5 py-2 text-center font-extrabold w-[42px] min-w-[42px] border-r border-amber-300/30`}
                  >
                    <button
                      type="button"
                      onClick={() => setPinSession((p) => !p)}
                      className="inline-flex flex-col items-center justify-center gap-0.5 text-white/95 hover:text-white cursor-pointer"
                      title={pinSession ? 'Unpin M/A/E column' : 'Pin M/A/E column'}
                    >
                      {pinSession ? (
                        <Pin className="w-3 h-3 text-amber-300" />
                      ) : (
                        <PinOff className="w-3 h-3 opacity-70" />
                      )}
                      <span className="text-[9px] leading-none">M/A/E</span>
                    </button>
                  </th>
                  {dayColumns.map((col) => (
                    <th
                      key={col.day}
                      className={`px-1 py-2 text-center font-extrabold min-w-[30px] border-r border-white/25 ${
                        col.isWeekend ? 'bg-white/20' : ''
                      }`}
                    >
                      <div>{col.day}</div>
                      <div className="text-[9px] font-semibold opacity-85">{col.letter}</div>
                    </th>
                  ))}
                  <th className="px-2.5 py-2 text-center font-extrabold bg-violet-700/85 min-w-[58px] border-l border-white/25">
                    Total
                  </th>
                  <th className="px-2.5 py-2 text-center font-extrabold bg-pink-600/90 min-w-[70px] border-l border-white/25">
                    Total Days
                  </th>
                </tr>
              </thead>

              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={daysInMonth + 4}
                      className="py-10 text-center text-slate-400 font-semibold"
                    >
                      No members match the current filter.
                    </td>
                  </tr>
                ) : (
                  pagination.pageItems.map(({ member, record, stats }, rowIdx) => {
                    const sessionRows: {
                      slot: 'M' | 'A' | 'E';
                      shortLabel: string;
                      total: number;
                      activeColor: string;
                      badgeColor: string;
                      pillColor: string;
                    }[] = [
                      {
                        slot: 'M',
                        shortLabel: 'M',
                        total: stats.preachingMorning,
                        activeColor: 'bg-amber-500 border-amber-500',
                        badgeColor: 'text-amber-700 bg-amber-100/90',
                        pillColor: 'bg-amber-100 text-amber-700',
                      },
                      {
                        slot: 'A',
                        shortLabel: 'A',
                        total: stats.preachingAfternoon,
                        activeColor: 'bg-sky-500 border-sky-500',
                        badgeColor: 'text-sky-700 bg-sky-100/90',
                        pillColor: 'bg-sky-100 text-sky-700',
                      },
                      {
                        slot: 'E',
                        shortLabel: 'E',
                        total: stats.preachingEvening,
                        activeColor: 'bg-violet-500 border-violet-500',
                        badgeColor: 'text-violet-700 bg-violet-100/90',
                        pillColor: 'bg-violet-100 text-violet-700',
                      },
                    ];

                    return sessionRows.map((sr, sIdx) => (
                      <tr
                        key={`${member.id}-${sr.slot}`}
                        className={
                          sIdx === 2
                            ? 'border-b-2 border-purple-200'
                            : 'border-b border-purple-100/80'
                        }
                      >
                        {sIdx === 0 && (
                          <td
                            rowSpan={3}
                            className="sticky left-0 z-20 bg-white px-2.5 py-2 border-r border-purple-100 align-middle w-[124px] min-w-[124px] max-w-[124px] sticky-col-shadow"
                          >
                            <div className="flex items-start gap-1.5">
                              <button
                                type="button"
                                onClick={() => toggleSelect(member.id)}
                                title={selectedIds.has(member.id) ? 'Selected (click to unselect)' : 'Click to select'}
                                className={`min-w-[22px] h-5 px-1 mt-0.5 rounded-md text-[10px] font-extrabold tabular-nums flex items-center justify-center shrink-0 cursor-pointer transition-all border ${
                                  selectedIds.has(member.id)
                                    ? 'bg-amber-400 border-amber-500 text-indigo-950 shadow-xs'
                                    : 'bg-purple-50 border-purple-200 text-indigo-900 hover:border-amber-400'
                                }`}
                              >
                                {pagination.startIdx + rowIdx + 1}
                              </button>
                              <div className="min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => emitOpenMemberProfile(member)}
                                  className="font-extrabold text-slate-800 hover:text-violet-700 hover:underline text-left truncate max-w-full block cursor-pointer"
                                  title={`Open full profile for ${member.name}`}
                                >
                                  {member.name}
                                </button>
                                {tagsVisible && (
                                  <p className="text-[10px] font-bold text-slate-500 truncate">
                                    {(() => {
                                      const f = getMemberHierarchyFields(member, fullHierarchy);
                                      return `${f.age} · ${stripPrefixNum(f.group)} · ${stripPrefixNum(f.unit)}`;
                                    })()}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1 text-[10px] font-extrabold">
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-400 text-amber-900">
                                M:{stats.preachingMorning}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-sky-100 border border-sky-400 text-sky-900">
                                A:{stats.preachingAfternoon}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-violet-100 border border-violet-400 text-violet-900">
                                E:{stats.preachingEvening}
                              </span>
                            </div>
                          </td>
                        )}

                        <td
                          className={`${
                            pinSession ? 'sticky left-[124px] z-20 sticky-col-shadow' : ''
                          } bg-white px-1.5 py-1 text-center border-r border-purple-200 w-[42px] min-w-[42px]`}
                        >
                          <span
                            className={`inline-flex items-center justify-center w-6 h-5 rounded-md text-[10px] font-extrabold ${sr.pillColor}`}
                          >
                            {sr.shortLabel}
                          </span>
                        </td>

                        {dayColumns.map((col) => {
                          const rawVal = record?.preaching?.[String(col.day)]?.[sr.slot];
                          const meta = getPreachingCodeMeta(rawVal);
                          const isLegacyTrue = rawVal === true;
                          const busy = busyKey === `${member.id}_${col.day}_${sr.slot}`;
                          const dayIso = `${monthKey}-${String(col.day).padStart(2, '0')}`;
                          const editSt = getDateEditStatus(dayIso, careUser, globalInputRule);
                          return (
                            <td
                              key={col.day}
                              className={`px-0.5 py-1 text-center border-r border-purple-100/90 ${col.tint}`}
                            >
                              <button
                                type="button"
                                disabled={busy || !editSt.allowed}
                                title={
                                  !editSt.allowed
                                    ? editSt.reason || 'Locked'
                                    : meta
                                    ? `${meta.code}: ${meta.option.label}`
                                    : isLegacyTrue
                                    ? 'Old tick (click to assign code number)'
                                    : 'Click to select preaching code'
                                }
                                onClick={(e) => editSt.allowed && openPicker(e, member, col.day, sr.slot, rawVal)}
                                className={`min-w-[38px] h-7 px-1 rounded-lg border-2 flex items-center justify-center mx-auto text-[11px] font-extrabold tabular-nums transition-all ${
                                  !editSt.allowed ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                                } ${
                                  meta
                                    ? `${meta.group.cellCls} shadow-xs`
                                    : isLegacyTrue
                                    ? 'bg-emerald-600 border-emerald-700 text-white shadow-xs'
                                    : !editSt.allowed
                                    ? 'bg-slate-100 border-slate-300'
                                    : 'bg-white border-slate-400 hover:border-sky-500 hover:bg-sky-50/40'
                                } ${busy ? 'opacity-50' : ''}`}
                              >
                                {meta ? (
                                  meta.code
                                ) : isLegacyTrue ? (
                                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                                ) : null}
                              </button>
                            </td>
                          );
                        })}

                        <td className="px-2 py-1 text-center font-extrabold border-l border-purple-100 bg-white">
                          <span className={`px-2 py-0.5 rounded-full text-[11px] ${sr.badgeColor}`}>
                            {sr.total}
                          </span>
                        </td>

                        {sIdx === 0 && (
                          <td
                            rowSpan={3}
                            className="px-2 py-2 text-center align-middle bg-pink-50/40 border-l border-pink-100"
                          >
                            <div className="text-lg font-extrabold text-pink-600">
                              {stats.preachingTotalDays}
                            </div>
                            <div className="text-[10px] font-bold text-slate-600">days</div>
                          </td>
                        )}
                      </tr>
                    ));
                  })
                )}
              </tbody>
              <tfoot>
                <tr className="bg-indigo-950 text-amber-200 font-black text-[10px]">
                  <td
                    style={{ left: 0 }}
                    className="sticky z-20 px-2.5 py-2 bg-indigo-950 border-t-2 border-amber-400 border-r border-amber-400/50"
                  >
                    TOTAL ({rows.length} members)
                  </td>
                  <td
                    className={`${
                      pinSession ? 'sticky left-[124px] z-20 sticky-col-shadow' : ''
                    } px-1.5 py-2 text-center bg-purple-950 border-t-2 border-amber-400 border-r border-amber-400/50`}
                  >
                    M/A/E
                  </td>
                  {dayColumns.map((col) => {
                    let daySum = 0;
                    rows.forEach((r) => {
                      const entry = r.record?.preaching?.[String(col.day)];
                      if (!entry) return;
                      if (entry.M) daySum += 1;
                      if (entry.A) daySum += 1;
                      if (entry.E) daySum += 1;
                    });
                    return (
                      <td
                        key={`pft-${col.day}`}
                        className="px-1 py-2 text-center border-t-2 border-amber-400 border-l border-purple-700/60 tabular-nums"
                      >
                        {daySum}
                      </td>
                    );
                  })}
                  <td className="px-2 py-2 text-center border-t-2 border-amber-400 border-l border-purple-700/60 tabular-nums">
                    {totals.m + totals.a + totals.e}
                  </td>
                  <td className="px-2 py-2 text-center border-t-2 border-amber-400 border-l border-purple-700/60 tabular-nums bg-purple-950">
                    {totals.days}d
                  </td>
                </tr>
              </tfoot>
            </table>
          </StickyTableScroll>
        </div>
      )}

      {/* VIEW 2: GRID VIEW */}
      {viewMode === 'grid' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
          {pagination.pageItems.map(({ member, stats }) => (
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
                <div className="text-right shrink-0">
                  <span className="text-lg font-extrabold text-pink-600">
                    {stats.preachingTotalDays}
                  </span>
                  <span className="text-[10px] font-bold text-slate-400 ml-1">days</span>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-amber-50 py-2">
                  <div className="text-sm font-extrabold text-amber-700">
                    {stats.preachingMorning}
                  </div>
                  <div className="text-[10px] font-bold text-amber-600">M</div>
                </div>
                <div className="rounded-xl bg-sky-50 py-2">
                  <div className="text-sm font-extrabold text-sky-700">
                    {stats.preachingAfternoon}
                  </div>
                  <div className="text-[10px] font-bold text-sky-600">A</div>
                </div>
                <div className="rounded-xl bg-violet-50 py-2">
                  <div className="text-sm font-extrabold text-violet-700">
                    {stats.preachingEvening}
                  </div>
                  <div className="text-[10px] font-bold text-violet-600">E</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW 3: LIST VIEW */}
      {viewMode === 'list' && (
        <div className="care-card rounded-3xl divide-y divide-purple-50 overflow-hidden">
          {pagination.pageItems.map(({ member, stats }) => (
            <div
              key={member.id}
              className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-sky-50/40 transition-colors"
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
              <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-extrabold">
                <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-700">
                  M:{stats.preachingMorning}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-sky-50 text-sky-700">
                  A:{stats.preachingAfternoon}
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-violet-50 text-violet-700">
                  E:{stats.preachingEvening}
                </span>
                <span className="px-2.5 py-0.5 rounded-lg bg-pink-100 text-pink-700">
                  {stats.preachingTotalDays}d
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW 4: SUMMARY VIEW */}
      {viewMode === 'summary' && (
        <div className="space-y-4">
          <div className="care-card rounded-3xl p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-slate-800">Preaching Range Distribution</h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
              {[
                { label: 'Preaching 0', val: totals.p0, cls: 'bg-slate-200 border border-slate-400 text-slate-800' },
                { label: '1 ~ 4 Days', val: totals.p1_4, cls: 'bg-sky-100 border border-sky-400 text-sky-800' },
                { label: '5 ~ 8 Days', val: totals.p5_8, cls: 'bg-indigo-100 border border-indigo-400 text-indigo-800' },
                { label: '9 ~ 12 Days', val: totals.p9_12, cls: 'bg-violet-100 border border-violet-400 text-violet-800' },
                { label: '12+ Days', val: totals.p12, cls: 'bg-emerald-100 border border-emerald-500 text-emerald-800' },
              ].map((item) => (
                <div key={item.label} className={`rounded-2xl p-4 ${item.cls}`}>
                  <div className="text-2xl font-extrabold">{item.val}</div>
                  <div className="text-[11px] font-bold mt-1">{item.label}</div>
                </div>
              ))}
            </div>
          </div>
          <CodeBreakdownCard
            title="Preaching Category & Code Totals"
            subtitle="All Preaching, Education, Worship/Event, Admin & Temple Construction sessions"
            icon={<Megaphone className="w-4 h-4" />}
            total={codeBreakdown.total}
            totalLabel="Sessions"
            groups={codeBreakdown.groups}
            legacyCount={codeBreakdown.legacyCount}
            legacyMembers={codeBreakdown.legacyMembers}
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
          sizeOptions={[15, 25, 50]}
        />
      )}

      <PreachingCodePicker
        open={Boolean(pickerState)}
        anchorRect={pickerState?.anchorRect || null}
        memberName={pickerState?.member.name || ''}
        slotLabel={pickerState?.slotLabel || ''}
        currentValue={pickerState?.currentValue}
        onSelect={(code) => {
          if (pickerState) {
            void handleSetCode(pickerState.member, pickerState.day, pickerState.slot, code);
          }
        }}
        onClose={() => setPickerState(null)}
      />
        </>
      )}
    </div>
  );
};
