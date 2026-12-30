import React, { useMemo, useState } from 'react';
import { useCare } from '../context/CareContext';
import { toggleAttendanceSlot } from '../services/careService';
import type { AttendanceCellValue, AttendanceSlot, Member } from '../types/care';
import { getAttendanceCodeMeta, type AttendanceSlotValue } from '../utils/attendanceCodes';
import { AttendanceCodePicker } from './AttendanceCodePicker';
import {
  buildAttendanceBreakdown,
  CodeBreakdownCard,
} from './CodeBreakdownPanel';
import { computeMemberStats, getDaysInMonth, getMonthWeeks } from '../utils/calendar';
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
  Filter,
  Sparkles,
  Users,
} from 'lucide-react';
import { CompactSearch } from './CompactSearch';

interface AttendanceViewProps {
  scope: ScopeSelection;
}

type AttendanceFilter = 'all' | '0w' | '1w_plus' | '4w_plus' | 'exact_1' | 'exact_2' | 'exact_3';
type SortBy = 'format' | 'name_asc' | 'name_desc' | 'total_desc' | 'total_asc' | 'status_desc' | 'status_asc';

export const AttendanceView: React.FC<AttendanceViewProps> = ({ scope }) => {
  const {
    careUser,
    monthKey,
    scopedHierarchy,
    fullHierarchy,
    recordsByMember,
    globalInputRule,
    effectiveInputRule,
  } = useCare();
  const isAdmin = careUser?.role === 'admin';
  const tagsVisible = useHierarchyTagsVisible();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<AttendanceFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('format');
  const [slotSort, setSlotSort] = useState<{ dateStr: string; slot: AttendanceSlot; dir: 'desc' | 'asc' } | null>(null);
  const [hFilter, setHFilter] = useState<MiniHierarchyFilter>(EMPTY_MINI_FILTER);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [busyKey, setBusyKey] = useState<string | null>(null);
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

  const scopedMembers = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

  const rows = useMemo(() => {
    return scopedMembers.map((member) => {
      const record = recordsByMember[member.id];
      const stats = computeMemberStats(record, weeks, daysInMonth);
      return { member, record, stats };
    });
  }, [scopedMembers, recordsByMember, weeks, daysInMonth]);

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
      const rank = (s: typeof a.stats) => (s.is4W ? 2 : s.is1W ? 1 : 0);
      const diff = rank(b.stats) - rank(a.stats);
      if (sortBy === 'status_desc') return diff !== 0 ? diff : b.stats.attendanceTotal - a.stats.attendanceTotal;
      return diff !== 0 ? -diff : a.stats.attendanceTotal - b.stats.attendanceTotal;
    });
  }, [rows, search, hFilter, filter, sortBy, slotSort, fullHierarchy]);

  const toggleSlotSort = (dateStr: string | null | undefined, slot: AttendanceSlot) => {
    if (!dateStr) return;
    setSortBy('format');
    setSlotSort((prev) => {
      if (!prev || prev.dateStr !== dateStr || prev.slot !== slot) return { dateStr, slot, dir: 'desc' };
      if (prev.dir === 'desc') return { dateStr, slot, dir: 'asc' };
      return null;
    });
  };

  const toggleTotalSort = () => {
    setSlotSort(null);
    setSortBy((prev) => (prev === 'total_desc' ? 'total_asc' : prev === 'total_asc' ? 'format' : 'total_desc'));
  };

  const toggleStatusSort = () => {
    setSlotSort(null);
    setSortBy((prev) => (prev === 'status_desc' ? 'status_asc' : prev === 'status_asc' ? 'format' : 'status_desc'));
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
    'bg-pink-50/70 border-pink-100',
    'bg-violet-50/70 border-violet-100',
    'bg-sky-50/70 border-sky-100',
    'bg-emerald-50/70 border-emerald-100',
    'bg-amber-50/70 border-amber-100',
  ];

  const weekHeaderPalette = [
    'bg-gradient-to-r from-rose-900 to-rose-800 text-amber-50',
    'bg-gradient-to-r from-purple-950 to-indigo-900 text-amber-50',
    'bg-gradient-to-r from-indigo-950 to-blue-900 text-amber-50',
    'bg-gradient-to-r from-emerald-950 to-teal-900 text-amber-50',
    'bg-gradient-to-r from-amber-800 to-amber-700 text-amber-50',
  ];

  return (
    <div className="space-y-2">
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
      {viewMode === 'table' && (
        <div className="rounded-3xl bg-white border border-purple-100 shadow-sm overflow-x-clip">
          <StickyTableScroll>
            <table className="w-full border-collapse text-xs">
              <thead>
                {/* Row 1: Week Group Headers */}
                <tr>
                  <th
                    rowSpan={3}
                    className="sticky left-0 z-30 bg-white px-3.5 py-3 text-left font-extrabold text-slate-800 border-b border-r border-purple-100 min-w-[140px] sm:min-w-[165px] sticky-col-shadow"
                  >
                    <div className="flex items-center gap-1.5">
                      <CalendarCheck2 className="w-4 h-4 text-pink-500 shrink-0" />
                      Member
                    </div>
                  </th>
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
                  <th
                    rowSpan={3}
                    onClick={toggleTotalSort}
                    title="Click to sort by Total attendance"
                    className="px-3 py-3 text-center font-extrabold text-violet-800 bg-violet-100/80 hover:bg-violet-200/80 border-b border-l border-purple-200 min-w-[78px] cursor-pointer select-none transition-colors"
                  >
                    <span className="inline-flex items-center justify-center gap-1">
                      Total
                      {sortBy === 'total_desc' ? (
                        <ArrowDown className="w-3 h-3 text-violet-900" />
                      ) : sortBy === 'total_asc' ? (
                        <ArrowUp className="w-3 h-3 text-violet-900" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-45" />
                      )}
                    </span>
                  </th>
                  <th
                    rowSpan={3}
                    onClick={toggleStatusSort}
                    title="Click to sort by Status (4W / 1W / 0W)"
                    className="px-3 py-3 text-center font-extrabold text-pink-800 bg-pink-100/80 hover:bg-pink-200/80 border-b border-l border-pink-200 min-w-[84px] cursor-pointer select-none transition-colors"
                  >
                    <span className="inline-flex items-center justify-center gap-1">
                      Status
                      {sortBy === 'status_desc' ? (
                        <ArrowDown className="w-3 h-3 text-pink-900" />
                      ) : sortBy === 'status_asc' ? (
                        <ArrowUp className="w-3 h-3 text-pink-900" />
                      ) : (
                        <ArrowUpDown className="w-3 h-3 opacity-45" />
                      )}
                    </span>
                  </th>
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
                      colSpan={weeks.length * 4 + 3}
                      className="py-10 text-center text-slate-400 font-semibold"
                    >
                      No members match the current filter.
                    </td>
                  </tr>
                ) : (
                  pagination.pageItems.map(({ member, record, stats }, rowIdx) => (
                    <tr
                      key={member.id}
                      className="hover:bg-pink-50/40 transition-colors border-b border-purple-50"
                    >
                      <td className="sticky left-0 z-20 bg-white px-3 py-2.5 border-r border-purple-100 sticky-col-shadow">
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
                              className="font-extrabold text-slate-800 hover:text-violet-700 hover:underline text-left truncate max-w-[115px] sm:max-w-[140px] block cursor-pointer"
                              title={`Open full profile for ${member.name}`}
                            >
                              {member.name}
                            </button>
                            {tagsVisible && (
                              <p className="text-[10px] font-bold text-slate-500 truncate max-w-[115px] sm:max-w-[140px]">
                                {(() => {
                                  const f = getMemberHierarchyFields(member, fullHierarchy);
                                  return `${f.age} · ${stripPrefixNum(f.group)} · ${stripPrefixNum(f.unit)}`;
                                })()}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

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

                      {/* Total */}
                      <td className="px-3 py-2.5 text-center font-extrabold text-sm text-violet-700 bg-violet-50/40 border-l border-purple-100">
                        {stats.attendanceTotal}
                      </td>

                      {/* 1 W / 4 W Badge */}
                      <td className="px-2 py-2.5 text-center bg-pink-50/30 border-l border-pink-100">
                        <WorshipBadge is4W={stats.is4W} is1W={stats.is1W} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>

              {/* Updated Weekly Totals Footer */}
              {filteredRows.length > 0 && (
                <tfoot>
                  <tr className="bg-purple-50 border-t-2 border-purple-200 font-extrabold text-slate-700">
                    <td className="sticky left-0 z-20 bg-purple-50 px-3.5 py-2.5 border-r border-purple-200 sticky-col-shadow">
                      <div className="flex items-center gap-1.5 text-[11px] text-violet-800 whitespace-nowrap">
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        This Week / 1 W / 4 W
                      </div>
                    </td>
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
                    <td className="px-3 py-2 text-center bg-violet-100/80 whitespace-nowrap">
                      <div className="text-xs font-extrabold">
                        <span className="text-rose-700">{totals.zeroW}</span>
                        <span className="text-slate-500 mx-1">/</span>
                        <span className="text-emerald-800">{totals.oneW}</span>
                      </div>
                      <div className="text-[10px] font-bold text-slate-600 mt-0.5">0 / 1+</div>
                    </td>
                    <td className="px-2 py-2 text-center bg-pink-100/70 whitespace-nowrap">
                      <div className="text-xs font-extrabold">
                        <span className="text-emerald-800">{totals.oneW}</span>
                        <span className="text-slate-500 mx-1">/</span>
                        <span className="text-violet-800">{totals.fourW}</span>
                      </div>
                      <div className="text-[10px] font-bold text-slate-600 mt-0.5">
                        1 W / 4 W
                      </div>
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </StickyTableScroll>
        </div>
      )}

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
