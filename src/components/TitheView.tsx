import React, { useEffect, useMemo, useState } from 'react';
import { useCare } from '../context/CareContext';
import { toggleTitheWeek } from '../services/careService';
import type { CategorySubView, CategorySubViewRequest, Member } from '../types/care';
import {
  CategoryFocusPanel,
  CategoryModeBar,
  CategoryTargetPanel,
  useCategoryTargets,
  type CategoryFocusMemberRow,
} from './CategoryFocusTarget';
import { computeMemberStats, getDaysInMonth, getMonthWeeks } from '../utils/calendar';
import { getHierarchyIndex, getMemberHierarchyFields, memberMatchesSearch } from '../utils/scope';
import { getAgeOrderIndex, stripPrefixNum } from '../utils/ordering';
import { EMPTY_MINI_FILTER, HierarchyFilterBar, type MiniHierarchyFilter } from './HierarchyFilterBar';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { LeaderInputAccessBadge } from './InputWindowControl';
import { getWeekEditStatus } from '../utils/inputWindow';
import { CuteSelect } from './CuteSelect';
import { StickyTableScroll } from './StickyTableScroll';
import { emitOpenMemberProfile, useHierarchyTagsVisible } from '../utils/careEvents';
import { ViewModeBar, type ViewMode } from './ViewModeBar';
import { PaginationBar, usePagination } from './PaginationBar';
import { ArrowUpDown, Check, Coins, Filter, X } from 'lucide-react';
import { CompactSearch } from './CompactSearch';

interface TitheViewProps {
  scope: ScopeSelection;
  requestedSubView?: CategorySubViewRequest | null;
}

type TitheFilter = 'all' | 'paid' | 'unpaid';
type SortBy = 'format' | 'name_asc' | 'name_desc' | 'weeks_desc' | 'weeks_asc';

export const TitheView: React.FC<TitheViewProps> = ({ scope, requestedSubView }) => {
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
  const [focusBucket, setFocusBucket] = useState<string>(requestedSubView?.focusBucket || '1w');
  const targetsByMember = useCategoryTargets('tithe', monthKey, careUser);

  useEffect(() => {
    if (!requestedSubView) return;
    setSubView(requestedSubView.view);
    if (requestedSubView.focusBucket) setFocusBucket(requestedSubView.focusBucket);
  }, [requestedSubView?.ts, requestedSubView?.view, requestedSubView?.focusBucket]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<TitheFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('format');
  const [hFilter, setHFilter] = useState<MiniHierarchyFilter>(EMPTY_MINI_FILTER);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const weeks = useMemo(() => getMonthWeeks(monthKey), [monthKey]);
  const daysInMonth = useMemo(() => getDaysInMonth(monthKey), [monthKey]);

  const scopedMembers = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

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

  const rows = useMemo(() => {
    let list = scopedMembers.map((member) => {
      const record = recordsByMember[member.id];
      const stats = computeMemberStats(record, weeks, daysInMonth);
      return { member, record, stats };
    });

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

    if (filter === 'paid') list = list.filter((r) => r.stats.tithePaidAny);
    if (filter === 'unpaid') list = list.filter((r) => !r.stats.tithePaidAny);

    if (sortBy === 'format') return list;
    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return a.member.name.localeCompare(b.member.name);
      if (sortBy === 'name_desc') return b.member.name.localeCompare(a.member.name);
      if (sortBy === 'weeks_desc') return b.stats.titheWeeksPaid - a.stats.titheWeeksPaid;
      return a.stats.titheWeeksPaid - b.stats.titheWeeksPaid;
    });
  }, [scopedMembers, recordsByMember, weeks, daysInMonth, search, hFilter, filter, sortBy, fullHierarchy]);

  const titheResetKey = `${scope.projectId}|${scope.areaId}|${scope.ageId}|${scope.groupId}|${scope.unitId}|${search}|${filter}|${sortBy}|${hFilter.age}|${hFilter.group}|${hFilter.unit}`;
  const pagination = usePagination(rows, 50, titheResetKey);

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

  const summary = useMemo(() => {
    const paidCount = rows.filter((r) => r.stats.tithePaidAny).length;
    const unpaidCount = rows.length - paidCount;
    const perWeek = weeks.map((w) =>
      rows.filter((r) => Boolean(r.record?.tithe?.[w.weekKey])).length
    );
    return { paidCount, unpaidCount, perWeek };
  }, [rows, weeks]);

  const handleToggle = async (member: Member, weekKey: string, current: boolean) => {
    if (!careUser) return;
    const wk = weeks.find((w) => w.weekKey === weekKey);
    if (wk && !getWeekEditStatus(wk, monthKey, careUser, globalInputRule).allowed) return;
    const k = `${member.id}_${weekKey}`;
    setBusyKey(k);
    try {
      await toggleTitheWeek(monthKey, member, weekKey, !current, careUser);
    } finally {
      setBusyKey(null);
    }
  };

  const focusRows = useMemo<CategoryFocusMemberRow[]>(
    () =>
      scopedMembers.map((member) => {
        const stats = computeMemberStats(recordsByMember[member.id], weeks, daysInMonth);
        const prevStats = computeMemberStats(prevRecordsByMember[member.id], weeks, daysInMonth);
        return {
          member,
          value: stats.titheWeeksPaid,
          lastValue: prevStats.titheWeeksPaid,
          lastDisplay: `Last: ${prevStats.titheWeeksPaid}W`,
          displayBadge: `${stats.titheWeeksPaid}W`,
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
        category="tithe"
        subView={subView}
        onSubViewChange={setSubView}
        focusBucket={focusBucket}
        onFocusBucketChange={setFocusBucket}
        targetCount={scopedTargetCount}
      />
      {subView === 'focus' ? (
        <CategoryFocusPanel
          category="tithe"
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
          category="tithe"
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
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-amber-500">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Members</span>
          <span className="text-sm font-black text-slate-800 tabular-nums">{rows.length}</span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-emerald-500">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Tither</span>
          <span className="text-sm font-black text-emerald-600 tabular-nums">{summary.paidCount}</span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-rose-500">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Non Tither</span>
          <span className="text-sm font-black text-rose-600 tabular-nums">{summary.unpaidCount}</span>
        </div>
      </div>

      {/* Compact Controls & View Switcher */}
      <div className="care-card rounded-xl px-2 py-1.5 flex flex-col lg:flex-row lg:items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 flex-1">
          <CompactSearch value={search} onChange={setSearch} focusRingClass="focus:border-amber-400" />
          <div className="flex items-center gap-1">
            <Filter className="w-3 h-3 text-amber-500 hidden sm:block" />
            <CuteSelect
              value={filter}
              onChange={(v) => setFilter(v as TitheFilter)}
              tone="amber"
              size="xs"
              menuTitle="Tithe Filter"
              options={[
                { value: 'all', label: 'All Status' },
                { value: 'paid', label: 'Tither' },
                { value: 'unpaid', label: 'Non Tither' },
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
                { value: 'weeks_desc', label: 'Most Weeks' },
                { value: 'weeks_asc', label: 'Least Weeks' },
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
                <tr className="bg-gradient-to-r from-indigo-950 via-amber-800 to-purple-950 text-amber-50 border-b-2 border-amber-400/70">
                  <th className="sticky left-0 z-30 bg-indigo-950 px-3.5 py-3 text-left font-extrabold min-w-[140px] sm:min-w-[165px] sticky-col-shadow">
                    <div className="flex items-center gap-1.5">
                      <Coins className="w-4 h-4 shrink-0" />
                      Member
                    </div>
                  </th>
                  {weeks.map((w) => (
                    <th
                      key={w.weekKey}
                      className="px-3 py-2.5 text-center font-extrabold min-w-[88px] whitespace-nowrap"
                    >
                      <div>{w.label}</div>
                      <div className="text-[10px] font-semibold opacity-85">{w.rangeLabel}</div>
                    </th>
                  ))}
                  <th className="px-3 py-3 text-center font-extrabold min-w-[68px]">Weeks</th>
                  <th className="px-3 py-3 text-center font-extrabold min-w-[90px]">Result</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={weeks.length + 3}
                      className="py-10 text-center text-slate-400 font-semibold"
                    >
                      No members match the current filter.
                    </td>
                  </tr>
                ) : (
                  pagination.pageItems.map(({ member, record, stats }, rowIdx) => (
                    <tr
                      key={member.id}
                      className="border-b border-purple-50 hover:bg-amber-50/40"
                    >
                      <td className="sticky left-0 z-20 bg-white px-3 py-3 border-r border-purple-100 sticky-col-shadow">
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

                      {weeks.map((w) => {
                        const checked = Boolean(record?.tithe?.[w.weekKey]);
                        const busy = busyKey === `${member.id}_${w.weekKey}`;
                        const wkSt = getWeekEditStatus(w, monthKey, careUser, globalInputRule);
                        return (
                          <td key={w.weekKey} className="px-2 py-2.5 text-center">
                            <button
                              type="button"
                              disabled={busy || !wkSt.allowed}
                              title={!wkSt.allowed ? wkSt.reason : checked ? 'Tither (click to uncheck)' : 'Click to mark Tither'}
                              onClick={() => wkSt.allowed && handleToggle(member, w.weekKey, checked)}
                              className={`w-7 h-7 rounded-xl border-2 flex items-center justify-center mx-auto transition-all ${
                                !wkSt.allowed ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                              } ${
                                checked
                                  ? 'bg-gradient-to-br from-emerald-500 to-teal-500 border-emerald-500 text-white shadow-sm scale-105'
                                  : !wkSt.allowed
                                  ? 'bg-slate-100 border-slate-300'
                                  : 'bg-white border-slate-400 hover:border-amber-500'
                              } ${busy ? 'opacity-50' : ''}`}
                            >
                              {checked && <Check className="w-4 h-4 stroke-[3]" />}
                            </button>
                          </td>
                        );
                      })}

                      <td className="px-3 py-2.5 text-center font-extrabold text-sm text-amber-700">
                        {stats.titheWeeksPaid}
                      </td>

                      <td className="px-3 py-2.5 text-center">
                        <TitheStatusIcon paid={stats.tithePaidAny} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>

              {rows.length > 0 && (
                <tfoot>
                  <tr className="bg-amber-50 border-t-2 border-amber-200 font-extrabold text-amber-900">
                    <td className="sticky left-0 z-20 bg-amber-50 px-3.5 py-2.5 border-r border-amber-200 sticky-col-shadow">
                      Total
                    </td>
                    {summary.perWeek.map((cnt, idx) => (
                      <td key={idx} className="px-2 py-2.5 text-center text-emerald-700">
                        {cnt}
                      </td>
                    ))}
                    <td className="px-3 py-2.5 text-center">—</td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 text-emerald-600 font-extrabold">
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                        {summary.paidCount}
                      </span>
                      <span className="text-slate-500 mx-1.5">·</span>
                      <span className="inline-flex items-center gap-0.5 text-rose-600 font-extrabold">
                        <X className="w-3.5 h-3.5 stroke-[3]" />
                        {summary.unpaidCount}
                      </span>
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
          {pagination.pageItems.map(({ member, record, stats }) => (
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
                <TitheStatusIcon paid={stats.tithePaidAny} />
              </div>
              <div className="flex items-center justify-between gap-1.5">
                {weeks.map((w) => {
                  const checked = Boolean(record?.tithe?.[w.weekKey]);
                  const wkSt = getWeekEditStatus(w, monthKey, careUser, globalInputRule);
                  return (
                    <button
                      key={w.weekKey}
                      type="button"
                      disabled={!wkSt.allowed}
                      title={!wkSt.allowed ? wkSt.reason : undefined}
                      onClick={() => wkSt.allowed && handleToggle(member, w.weekKey, checked)}
                      className={`flex-1 py-2 rounded-xl border text-[11px] font-extrabold transition-all ${
                        !wkSt.allowed ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                      } ${
                        checked
                          ? 'bg-emerald-500 border-emerald-500 text-white shadow-xs'
                          : 'bg-white border-slate-200 text-slate-500 hover:border-amber-300'
                      }`}
                    >
                      {w.shortLabel}
                    </button>
                  );
                })}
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
              className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-amber-50/40 transition-colors"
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
              <div className="flex items-center gap-2 shrink-0">
                <span className="px-2.5 py-1 rounded-xl bg-amber-50 text-amber-700 text-xs font-extrabold">
                  {stats.titheWeeksPaid} wk
                </span>
                <TitheStatusIcon paid={stats.tithePaidAny} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW 4: SUMMARY VIEW */}
      {viewMode === 'summary' && (
        <div className="care-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-slate-800">Weekly Tither Summary</h3>
            <div className="flex items-center gap-3 text-xs font-extrabold">
              <span className="inline-flex items-center gap-1 text-emerald-600">
                <Check className="w-4 h-4 stroke-[3]" /> {summary.paidCount} Tither
              </span>
              <span className="inline-flex items-center gap-1 text-rose-600">
                <X className="w-4 h-4 stroke-[3]" /> {summary.unpaidCount} Non Tither
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {weeks.map((w, idx) => (
              <div
                key={w.weekKey}
                className="rounded-2xl bg-white border border-amber-100 p-3.5 text-center"
              >
                <p className="text-xs font-extrabold text-slate-700">{w.label}</p>
                <p className="text-[10px] font-semibold text-slate-400">{w.rangeLabel}</p>
                <p className="text-2xl font-extrabold text-emerald-600 mt-1.5">
                  {summary.perWeek[idx]}
                </p>
              </div>
            ))}
          </div>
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
        </>
      )}
    </div>
  );
};

const TitheStatusIcon: React.FC<{ paid: boolean }> = ({ paid }) =>
  paid ? (
    <span
      className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-emerald-100 border-2 border-emerald-500 text-emerald-700"
      title="Tither"
    >
      <Check className="w-4 h-4 stroke-[3]" />
    </span>
  ) : (
    <span
      className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-rose-100 border-2 border-rose-500 text-rose-700"
      title="Non Tither"
    >
      <X className="w-4 h-4 stroke-[3]" />
    </span>
  );
