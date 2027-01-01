import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCare } from '../context/CareContext';
import { saveVisitWeek } from '../services/careService';
import type {
  CategorySubView,
  CategorySubViewRequest,
  HierarchyState,
  Member,
  VisitWeekEntry,
} from '../types/care';
import {
  CategoryFocusPanel,
  CategoryModeBar,
  CategoryTargetPanel,
  useCategoryTargets,
  type CategoryFocusMemberRow,
} from './CategoryFocusTarget';
import { computeMemberStats, getDaysInMonth, getMonthWeeks } from '../utils/calendar';
import { getMemberHierarchyFields, memberMatchesSearch } from '../utils/scope';
import { getAgeOrderIndex, stripPrefixNum } from '../utils/ordering';
import { EMPTY_MINI_FILTER, HierarchyFilterBar, type MiniHierarchyFilter } from './HierarchyFilterBar';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import { MemberSearchPicker } from './MemberSearchPicker';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { LeaderInputAccessBadge } from './InputWindowControl';
import { getWeekEditStatus } from '../utils/inputWindow';
import { CuteSelect } from './CuteSelect';
import { StickyTableScroll } from './StickyTableScroll';
import { emitOpenMemberProfile, useHierarchyTagsVisible } from '../utils/careEvents';
import { ViewModeBar, type ViewMode } from './ViewModeBar';
import { PaginationBar, usePagination } from './PaginationBar';
import { TargetStudyModal } from './StudyAndVisitModals';
import {
  ArrowUpDown,
  Check,
  Filter,
  HeartHandshake,
  Home,
  Maximize2,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import { CompactSearch } from './CompactSearch';

interface VisitViewProps {
  scope: ScopeSelection;
  requestedSubView?: CategorySubViewRequest | null;
}

type VisitFilter = 'all' | 'visited' | 'not_visited' | 'unity';
type SortBy = 'format' | 'name_asc' | 'name_desc' | 'visits_desc';

export const VisitView: React.FC<VisitViewProps> = ({ scope, requestedSubView }) => {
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
  const [focusBucket, setFocusBucket] = useState<string>(requestedSubView?.focusBucket || 'v1');
  const targetsByMember = useCategoryTargets('visit', monthKey, careUser);

  useEffect(() => {
    if (!requestedSubView) return;
    setSubView(requestedSubView.view);
    if (requestedSubView.focusBucket) setFocusBucket(requestedSubView.focusBucket);
  }, [requestedSubView?.ts, requestedSubView?.view, requestedSubView?.focusBucket]);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<VisitFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('format');
  const [hFilter, setHFilter] = useState<MiniHierarchyFilter>(EMPTY_MINI_FILTER);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [viewMode, setViewMode] = useState<ViewMode>('table');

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

    if (filter === 'visited') list = list.filter((r) => r.stats.visitedAny);
    if (filter === 'not_visited') list = list.filter((r) => !r.stats.visitedAny);
    if (filter === 'unity') list = list.filter((r) => r.stats.unityVisitsCount > 0);

    if (sortBy === 'format') return list;
    return [...list].sort((a, b) => {
      if (sortBy === 'name_asc') return a.member.name.localeCompare(b.member.name);
      if (sortBy === 'name_desc') return b.member.name.localeCompare(a.member.name);
      return b.stats.visitsCount - a.stats.visitsCount;
    });
  }, [scopedMembers, recordsByMember, weeks, daysInMonth, search, hFilter, filter, sortBy, fullHierarchy]);

  const visitResetKey = `${scope.projectId}|${scope.areaId}|${scope.ageId}|${scope.groupId}|${scope.unitId}|${search}|${filter}|${sortBy}|${hFilter.age}|${hFilter.group}|${hFilter.unit}`;
  const pagination = usePagination(rows, 25, visitResetKey);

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
    let visitedMembers = 0;
    let totalVisits = 0;
    let unityVisits = 0;
    const perWeek = weeks.map(() => ({ visits: 0, unity: 0 }));

    rows.forEach(({ record, stats }) => {
      if (stats.visitedAny) visitedMembers += 1;
      totalVisits += stats.visitsCount;
      unityVisits += stats.unityVisitsCount;
      weeks.forEach((w, idx) => {
        const v = record?.visits?.[w.weekKey];
        if (!v) return;
        const hasAny =
          Boolean(v.visitor1?.trim()) ||
          Boolean(v.visitor2?.trim()) ||
          Boolean(v.visitor3?.trim()) ||
          Boolean(v.subject?.trim()) ||
          Boolean(v.unityVisit);
        if (hasAny) perWeek[idx].visits += 1;
        if (v.unityVisit) perWeek[idx].unity += 1;
      });
    });

    return {
      visitedMembers,
      notVisited: rows.length - visitedMembers,
      totalVisits,
      unityVisits,
      perWeek,
    };
  }, [rows, weeks]);

  const handleSave = async (member: Member, weekKey: string, entry: VisitWeekEntry) => {
    if (!careUser) return;
    const wk = weeks.find((w) => w.weekKey === weekKey);
    if (wk && !getWeekEditStatus(wk, monthKey, careUser, globalInputRule).allowed) return;
    await saveVisitWeek(monthKey, member, weekKey, entry, careUser);
  };

  const focusRows = useMemo<CategoryFocusMemberRow[]>(
    () =>
      scopedMembers.map((member) => {
        const stats = computeMemberStats(recordsByMember[member.id], weeks, daysInMonth);
        const prevStats = computeMemberStats(prevRecordsByMember[member.id], weeks, daysInMonth);
        return {
          member,
          value: stats.visitsCount,
          lastValue: prevStats.visitsCount,
          lastDisplay: `Last: ${prevStats.visitsCount}W`,
          unityCount: stats.unityVisitsCount,
          displayBadge:
            stats.unityVisitsCount > 0
              ? `${stats.visitsCount}W · Unity`
              : `${stats.visitsCount}W`,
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
        category="visit"
        subView={subView}
        onSubViewChange={setSubView}
        focusBucket={focusBucket}
        onFocusBucketChange={setFocusBucket}
        targetCount={scopedTargetCount}
      />
      {subView === 'focus' ? (
        <CategoryFocusPanel
          category="visit"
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
          category="visit"
          monthKey={monthKey}
          rows={focusRows}
          fullHierarchy={fullHierarchy}
          careUser={careUser}
          targetsByMember={targetsByMember}
        />
      ) : (
        <>
      {/* Ultra-compact KPI Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        <LeaderInputAccessBadge rule={effectiveInputRule} isAdmin={isAdmin} />
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-rose-500">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Members</span>
          <span className="text-sm font-black text-slate-800 tabular-nums">{rows.length}</span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-emerald-500">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Visited</span>
          <span className="text-sm font-black text-emerald-600 tabular-nums">{summary.visitedMembers}</span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-violet-500">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Unity</span>
          <span className="text-sm font-black text-violet-600 tabular-nums">{summary.unityVisits}</span>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl care-card border-l-[3px] border-l-amber-500">
          <span className="text-[10px] font-bold text-slate-500 uppercase">Visit 0</span>
          <span className="text-sm font-black text-amber-600 tabular-nums">{summary.notVisited}</span>
        </div>
      </div>

      {/* Compact Controls & View Switcher */}
      <div className="care-card rounded-xl px-2 py-1.5 flex flex-col lg:flex-row lg:items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 flex-1">
          <CompactSearch value={search} onChange={setSearch} focusRingClass="focus:border-rose-400" />
          <div className="flex items-center gap-1">
            <Filter className="w-3 h-3 text-rose-500 hidden sm:block" />
            <CuteSelect
              value={filter}
              onChange={(v) => setFilter(v as VisitFilter)}
              tone="pink"
              size="xs"
              menuTitle="Visit Filter"
              options={[
                { value: 'all', label: 'All Visit Status' },
                { value: 'visited', label: 'Visited' },
                { value: 'not_visited', label: 'Visit 0' },
                { value: 'unity', label: 'Unity Visit' },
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
                { value: 'visits_desc', label: 'Most Visits' },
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

      {/* VIEW 1: TABLE VIEW (Sticky Member Column + Weekly Visit Boxes) */}
      {viewMode === 'table' && (
        <div className="rounded-3xl bg-white border border-purple-100 shadow-sm overflow-x-clip">
          <StickyTableScroll>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-gradient-to-r from-rose-950 via-purple-950 to-indigo-950 text-amber-50 border-b-2 border-amber-400/70">
                  <th className="sticky left-0 z-30 bg-rose-950 px-3.5 py-3 text-left font-extrabold min-w-[140px] sm:min-w-[160px] sticky-col-shadow">
                    <div className="flex items-center gap-1.5">
                      <Home className="w-4 h-4 shrink-0" />
                      Member
                    </div>
                  </th>
                  {weeks.map((w) => (
                    <th
                      key={w.weekKey}
                      className="px-2.5 py-2.5 text-center font-extrabold min-w-[235px] border-l border-white/25"
                    >
                      <div>{w.label}</div>
                      <div className="text-[10px] font-semibold opacity-85">{w.rangeLabel}</div>
                    </th>
                  ))}
                  <th className="px-3 py-3 text-center font-extrabold min-w-[74px] border-l border-white/25">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={weeks.length + 2}
                      className="py-10 text-center text-slate-400 font-semibold"
                    >
                      No members match the current filter.
                    </td>
                  </tr>
                ) : (
                  pagination.pageItems.map(({ member, record, stats }, rowIdx) => (
                    <tr
                      key={member.id}
                      className="border-b-2 border-purple-100 hover:bg-rose-50/20 align-top"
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
                              className="font-extrabold text-slate-800 hover:text-violet-700 hover:underline text-left truncate max-w-[115px] sm:max-w-[138px] block cursor-pointer"
                              title={`Open full profile for ${member.name}`}
                            >
                              {member.name}
                            </button>
                            {tagsVisible && (
                              <p className="text-[10px] font-bold text-slate-500 truncate max-w-[115px] sm:max-w-[138px]">
                                {(() => {
                                  const f = getMemberHierarchyFields(member, fullHierarchy);
                                  return `${f.age} · ${stripPrefixNum(f.group)} · ${stripPrefixNum(f.unit)}`;
                                })()}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-400 text-emerald-800 text-[10px] font-extrabold">
                            Visits: {stats.visitsCount}
                          </span>
                          {stats.unityVisitsCount > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-violet-100 border border-violet-400 text-violet-800 text-[10px] font-extrabold">
                              Unity: {stats.unityVisitsCount}
                            </span>
                          )}
                        </div>
                      </td>

                      {weeks.map((w) => {
                        const wkSt = getWeekEditStatus(w, monthKey, careUser, globalInputRule);
                        return (
                          <td
                            key={`${member.id}-${w.weekKey}`}
                            className="p-2 border-l border-purple-100 bg-purple-50/15"
                          >
                            <VisitWeekBox
                              member={member}
                              memberName={member.name}
                              weekLabel={`${w.label} (${w.rangeLabel})`}
                              initial={record?.visits?.[w.weekKey]}
                              mainZionMembers={fullHierarchy.members.filter(
                                (m) => !m.deleted && m.projectId === member.projectId
                              )}
                              hierarchy={fullHierarchy}
                              locked={!wkSt.allowed}
                              lockReason={wkSt.reason}
                              onSave={(entry) => handleSave(member, w.weekKey, entry)}
                            />
                          </td>
                        );
                      })}

                      <td className="px-3 py-3 text-center align-middle bg-pink-50/30 border-l border-purple-100">
                        <div className="text-base font-extrabold text-rose-600">
                          {stats.visitsCount}
                        </div>
                        <div className="text-[10px] font-bold text-violet-700 mt-0.5">
                          {stats.unityVisitsCount} Unity
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>

              {rows.length > 0 && (
                <tfoot>
                  <tr className="bg-rose-50 border-t-2 border-rose-200 font-extrabold text-rose-900">
                    <td className="sticky left-0 z-20 bg-rose-50 px-3.5 py-2.5 border-r border-rose-200 sticky-col-shadow">
                      Total
                    </td>
                    {summary.perWeek.map((pw, idx) => (
                      <td key={idx} className="px-2 py-2.5 text-center border-l border-rose-200">
                        <span className="text-emerald-700">{pw.visits} Visits</span>
                        <span className="text-slate-500 mx-1.5">·</span>
                        <span className="text-violet-700">{pw.unity} Unity</span>
                      </td>
                    ))}
                    <td className="px-2 py-2.5 text-center border-l border-rose-200 text-rose-700">
                      {summary.totalVisits}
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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {pagination.pageItems.map(({ member, record, stats }) => (
            <div key={member.id} className="care-card rounded-3xl p-4 space-y-3">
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
                  <MemberHierarchyBadges member={member} hierarchy={fullHierarchy} compact />
                </div>
                <span className="px-2.5 py-1 rounded-xl bg-rose-50 text-rose-600 text-xs font-extrabold shrink-0">
                  {stats.visitsCount} Visits
                </span>
              </div>
              <div className="space-y-2">
                {weeks.map((w) => {
                  const wkSt = getWeekEditStatus(w, monthKey, careUser, globalInputRule);
                  return (
                    <div key={w.weekKey} className="rounded-2xl bg-purple-50/40 p-2 border border-purple-100">
                      <p className="text-[10px] font-extrabold text-violet-700 mb-1.5">
                        {w.label} ({w.rangeLabel})
                      </p>
                      <VisitWeekBox
                        member={member}
                        memberName={member.name}
                        weekLabel={`${w.label} (${w.rangeLabel})`}
                        initial={record?.visits?.[w.weekKey]}
                        mainZionMembers={fullHierarchy.members.filter(
                          (m) => !m.deleted && m.projectId === member.projectId
                        )}
                        hierarchy={fullHierarchy}
                        locked={!wkSt.allowed}
                        lockReason={wkSt.reason}
                        onSave={(entry) => handleSave(member, w.weekKey, entry)}
                      />
                    </div>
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
              className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-rose-50/40"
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
                <span className="px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700">
                  Visits: {stats.visitsCount}
                </span>
                <span className="px-2.5 py-1 rounded-xl bg-violet-50 text-violet-700">
                  Unity: {stats.unityVisitsCount}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW 4: SUMMARY VIEW */}
      {viewMode === 'summary' && (
        <div className="care-card rounded-3xl p-5 space-y-4">
          <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
            <HeartHandshake className="w-4 h-4 text-rose-500" />
            Weekly Visit Summary
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {weeks.map((w, idx) => (
              <div
                key={w.weekKey}
                className="rounded-2xl bg-white border border-rose-100 p-3.5 text-center"
              >
                <p className="text-xs font-extrabold text-slate-700">{w.label}</p>
                <p className="text-[10px] font-semibold text-slate-400">{w.rangeLabel}</p>
                <p className="text-2xl font-extrabold text-emerald-600 mt-1.5">
                  {summary.perWeek[idx].visits}
                </p>
                <p className="text-[10px] font-bold text-violet-600">
                  {summary.perWeek[idx].unity} Unity Visit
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
          sizeOptions={[15, 25, 50]}
        />
      )}
        </>
      )}
    </div>
  );
};

interface VisitWeekBoxProps {
  member: Member;
  memberName: string;
  weekLabel: string;
  initial?: VisitWeekEntry;
  mainZionMembers: Member[];
  hierarchy: HierarchyState;
  locked?: boolean;
  lockReason?: string;
  onSave: (entry: VisitWeekEntry) => Promise<void>;
}

const VisitWeekBox: React.FC<VisitWeekBoxProps> = ({
  member,
  memberName,
  weekLabel,
  initial,
  mainZionMembers,
  hierarchy,
  locked = false,
  lockReason,
  onSave,
}) => {
  const { careUser } = useCare();
  const initV1 = initial?.visitor1 || '';
  const initV2 = initial?.visitor2 || '';
  const initV3 = initial?.visitor3 || '';
  const initUnity = Boolean(initial?.unityVisit);
  const initSubject = initial?.subject || '';
  const initStudyKey = initial?.studySubjectKey || '';
  const initStudyLabel = initial?.studySubjectLabel || '';
  const initStudyCat = initial?.studyCategory || '';
  const initStudySec = initial?.studySectionLabel || '';
  const initStudyDate = initial?.studyDate || '';
  const initStudyPreacher = initial?.studyPreacherName || '';
  const initLinkedStudyId = initial?.linkedStudyId || '';
  const initSavedAt = initial?.savedAt || 0;

  const [v1, setV1] = useState(initV1);
  const [v2, setV2] = useState(initV2);
  const [v3, setV3] = useState(initV3);
  const [unity, setUnity] = useState(initUnity);
  const [subject, setSubject] = useState(initSubject);
  const [studyKey, setStudyKey] = useState(initStudyKey);
  const [studyLabel, setStudyLabel] = useState(initStudyLabel);
  const [studyCat, setStudyCat] = useState(initStudyCat);
  const [studySec, setStudySec] = useState(initStudySec);
  const [studyDate, setStudyDate] = useState(initStudyDate);
  const [studyPreacher, setStudyPreacher] = useState(initStudyPreacher);
  const [linkedStudyId, setLinkedStudyId] = useState(initLinkedStudyId);
  const [studyPickerOpen, setStudyPickerOpen] = useState(false);
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [subjectDraft, setSubjectDraft] = useState(initSubject);
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Only sync when primitive values from Firestore actually change (never wipe while typing!)
  useEffect(() => {
    setV1(initV1);
    setV2(initV2);
    setV3(initV3);
    setUnity(initUnity);
    setSubject(initSubject);
    setStudyKey(initStudyKey);
    setStudyLabel(initStudyLabel);
    setStudyCat(initStudyCat);
    setStudySec(initStudySec);
    setStudyDate(initStudyDate);
    setStudyPreacher(initStudyPreacher);
    setLinkedStudyId(initLinkedStudyId);
  }, [initV1, initV2, initV3, initUnity, initSubject, initStudyKey, initStudyLabel, initStudyCat, initStudySec, initStudyDate, initStudyPreacher, initLinkedStudyId, initSavedAt]);

  const isDirty =
    v1 !== initV1 ||
    v2 !== initV2 ||
    v3 !== initV3 ||
    unity !== initUnity ||
    subject !== initSubject ||
    studyKey !== initStudyKey;

  const getMissingParts = (
    cv1: string,
    cv2: string,
    cv3: string,
    cUnity: boolean,
    cStudyKey: string,
    cStudyLabel: string,
    cNotes: string
  ): string[] => {
    const missing: string[] = [];
    if (!cv1.trim() && !cv2.trim() && !cv3.trim() && !cUnity) {
      missing.push('1 Visitor or Unity Visit');
    }
    if (!cStudyKey.trim() && !cStudyLabel.trim()) {
      missing.push('Subject');
    }
    if (!cNotes.trim()) {
      missing.push('Notes');
    }
    return missing;
  };

  const currentMissing = getMissingParts(v1, v2, v3, unity, studyKey, studyLabel, subject);
  const currentComplete = currentMissing.length === 0;
  const allCleared =
    !v1.trim() && !v2.trim() && !v3.trim() && !unity && !studyKey.trim() && !studyLabel.trim() && !subject.trim();

  const handleSave = async () => {
    setSaveError(null);
    if (!currentComplete && !allCleared) {
      setSaveError(`Required to save: ${currentMissing.join(' · ')}`);
      return;
    }
    setSaving(true);
    try {
      await onSave({
        visitor1: v1.trim(),
        visitor2: v2.trim(),
        visitor3: v3.trim(),
        unityVisit: unity,
        subject: subject.trim(),
        studySubjectKey: studyKey || undefined,
        studySubjectLabel: studyLabel || undefined,
        studyCategory: studyCat || undefined,
        studySectionLabel: studySec || undefined,
        studyDate: studyDate || undefined,
        studyPreacherName: studyPreacher || undefined,
        linkedStudyId: linkedStudyId || undefined,
      });
      if (currentComplete) {
        setJustSaved(true);
        window.setTimeout(() => setJustSaved(false), 2000);
      } else {
        setJustSaved(false);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      setSaveError(msg.replace('Firebase: ', ''));
    } finally {
      setSaving(false);
    }
  };

  const clearStampIfIncomplete = async (next: {
    v1?: string;
    v2?: string;
    v3?: string;
    unity?: boolean;
    studyKey?: string;
    studyLabel?: string;
    studyCat?: string;
    studySec?: string;
    studyDate?: string;
    studyPreacher?: string;
    linkedStudyId?: string;
    subject?: string;
  }) => {
    if (initSavedAt <= 0) return;
    const nv1 = next.v1 ?? v1;
    const nv2 = next.v2 ?? v2;
    const nv3 = next.v3 ?? v3;
    const nUnity = next.unity ?? unity;
    const nKey = next.studyKey ?? studyKey;
    const nLabel = next.studyLabel ?? studyLabel;
    const nSub = next.subject ?? subject;
    if (getMissingParts(nv1, nv2, nv3, nUnity, nKey, nLabel, nSub).length === 0) return;
    setJustSaved(false);
    try {
      await onSave({
        visitor1: nv1.trim(),
        visitor2: nv2.trim(),
        visitor3: nv3.trim(),
        unityVisit: nUnity,
        subject: nSub.trim(),
        studySubjectKey: nKey || undefined,
        studySubjectLabel: nLabel || undefined,
        studyCategory: (next.studyCat ?? studyCat) || undefined,
        studySectionLabel: (next.studySec ?? studySec) || undefined,
        studyDate: (next.studyDate ?? studyDate) || undefined,
        studyPreacherName: (next.studyPreacher ?? studyPreacher) || undefined,
        linkedStudyId: (next.linkedStudyId ?? linkedStudyId) || undefined,
      });
    } catch {}
  };

  const savedLabel =
    initSavedAt > 0 && currentComplete
      ? new Date(initSavedAt).toLocaleString('en-IN', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        })
      : '';

  return (
    <div className={`rounded-xl bg-white border border-purple-100 p-2 space-y-1.5 ${locked ? 'opacity-65' : ''}`} title={locked ? lockReason : undefined}>
      {locked && (
        <p className="text-[9px] font-extrabold uppercase tracking-wide text-rose-700 bg-rose-50 border border-rose-300 rounded px-1.5 py-0.5 text-center truncate">
          Locked{lockReason ? ` · ${lockReason}` : ''}
        </p>
      )}
      {/* Row 1: 3 Visitor Name boxes + Unity Visit Checkbox */}
      <div className="flex items-start gap-1.5">
        <div className="flex-1 space-y-1 min-w-0">
          <MemberSearchPicker
            value={v1}
            disabled={locked}
            onSelect={(m) => {
              const next = m ? m.name : '';
              setV1(next);
              setSaveError(null);
              if (!next) void clearStampIfIncomplete({ v1: next });
            }}
            members={mainZionMembers}
            hierarchy={hierarchy}
            tone="pink"
            placeholder="Visitor 1..."
          />
          <MemberSearchPicker
            value={v2}
            disabled={locked}
            onSelect={(m) => {
              const next = m ? m.name : '';
              setV2(next);
              setSaveError(null);
              if (!next) void clearStampIfIncomplete({ v2: next });
            }}
            members={mainZionMembers}
            hierarchy={hierarchy}
            tone="violet"
            placeholder="Visitor 2..."
          />
          <MemberSearchPicker
            value={v3}
            disabled={locked}
            onSelect={(m) => {
              const next = m ? m.name : '';
              setV3(next);
              setSaveError(null);
              if (!next) void clearStampIfIncomplete({ v3: next });
            }}
            members={mainZionMembers}
            hierarchy={hierarchy}
            tone="sky"
            placeholder="Visitor 3..."
          />
        </div>

        {/* Unity Visit Tick Box */}
        <button
          type="button"
          disabled={locked}
          onClick={() => {
            if (locked) return;
            const next = !unity;
            setUnity(next);
            setSaveError(null);
            if (!next) void clearStampIfIncomplete({ unity: next });
          }}
          className={`flex flex-col items-center justify-center px-2 py-2 rounded-xl border-2 transition-all shrink-0 w-[62px] ${
            locked ? 'cursor-not-allowed' : 'cursor-pointer'
          } ${
            unity
              ? 'bg-gradient-to-br from-violet-500 to-pink-500 border-violet-500 text-white shadow-xs'
              : 'bg-purple-50/40 border-purple-100 text-slate-500 hover:border-violet-300'
          }`}
          title={locked ? lockReason || 'Locked' : 'Unity Visit'}
        >
          <span
            className={`w-5 h-5 rounded-md border-2 flex items-center justify-center mb-1 ${
              unity ? 'bg-white text-violet-600 border-white' : 'bg-white border-slate-400'
            }`}
          >
            {unity && <Check className="w-3.5 h-3.5 stroke-[3]" />}
          </span>
          <span className="text-[10px] font-extrabold leading-tight text-center">
            Unity Visit
          </span>
        </button>
      </div>

      {/* Row 2: Study Subject Selector (All Study Subjects — live synced!) */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={locked}
          onClick={() => !locked && setStudyPickerOpen(true)}
          className={`flex-1 min-w-0 px-2 py-1.5 rounded-lg border text-left flex items-center justify-between gap-1.5 transition-all ${
            locked ? 'cursor-not-allowed' : 'cursor-pointer'
          } ${
            studyLabel
              ? 'bg-indigo-50 border-indigo-300 text-indigo-950 hover:border-amber-500'
              : 'bg-purple-50/40 border-purple-200 text-slate-400 hover:border-amber-400'
          }`}
          title={
            studyLabel
              ? `Study Subject: ${studyLabel}${studyDate ? `\nDate: ${studyDate}` : ''}${studyPreacher ? `\nPreacher: ${studyPreacher}` : ''}${linkedStudyId ? '\n✓ Synced to Study' : ''}`
              : 'Select Subject, Date & Preacher (updates Study live!)'
          }
        >
          <span className="text-[11px] font-bold truncate flex-1">
            {studyLabel ? (
              <>
                {linkedStudyId && (
                  <span className="px-1 py-0.5 rounded bg-emerald-100 border border-emerald-400 text-emerald-900 text-[8px] font-black mr-1">
                    ✓ Study
                  </span>
                )}
                {studySec && (
                  <span className="px-1 py-0.5 rounded bg-indigo-200/80 text-indigo-950 text-[9px] font-black mr-1">
                    {studySec}
                  </span>
                )}
                {studyLabel}
              </>
            ) : (
              'Subject...'
            )}
          </span>
        </button>
        {studyKey && !locked && (
          <button
            type="button"
            onClick={() => {
              setStudyKey('');
              setStudyLabel('');
              setStudyCat('');
              setStudySec('');
              setStudyDate('');
              setStudyPreacher('');
              setLinkedStudyId('');
              setSaveError(null);
              void clearStampIfIncomplete({
                studyKey: '',
                studyLabel: '',
                studyCat: '',
                studySec: '',
                studyDate: '',
                studyPreacher: '',
                linkedStudyId: '',
              });
            }}
            className="p-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 cursor-pointer shrink-0"
            title="Clear subject"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {studyPickerOpen && careUser && (
        <TargetStudyModal
          open={true}
          member={member}
          defaultDate={studyDate || undefined}
          defaultSubjectKey={studyKey || undefined}
          fullHierarchy={hierarchy}
          careUser={careUser}
          source="study"
          subtitle={`${weekLabel} · Updates BOTH Input → Study & this Visit week`}
          confirmLabel="Save Study & Link Visit"
          onSaved={async (newStudyId, saved) => {
            const nextKey = saved?.subjectKey || studyKey;
            const nextLabel = saved?.subjectLabel || studyLabel;
            const nextCat = saved?.academy || studyCat;
            const nextSec = saved?.sectionLabel || studySec;
            const nextDate = saved?.date || studyDate;
            const nextPreacher = saved?.preacherName || studyPreacher;
            setStudyKey(nextKey);
            setStudyLabel(nextLabel);
            setStudyCat(nextCat);
            setStudySec(nextSec);
            setStudyDate(nextDate);
            setStudyPreacher(nextPreacher);
            setLinkedStudyId(newStudyId);
            // Auto-save Visit week immediately so both Visit & Study stay 100% synced!
            // saveVisitWeek only sets savedAt when Visitor/Unity + Subject + Notes are all filled.
            await onSave({
              visitor1: v1.trim(),
              visitor2: v2.trim(),
              visitor3: v3.trim(),
              unityVisit: unity,
              subject: subject.trim(),
              studySubjectKey: nextKey || undefined,
              studySubjectLabel: nextLabel || undefined,
              studyCategory: nextCat || undefined,
              studySectionLabel: nextSec || undefined,
              studyDate: nextDate || undefined,
              studyPreacherName: nextPreacher || undefined,
              linkedStudyId: newStudyId,
            });
            setSaveError(null);
            if (getMissingParts(v1, v2, v3, unity, nextKey, nextLabel, subject).length === 0) {
              setJustSaved(true);
              window.setTimeout(() => setJustSaved(false), 2000);
            } else {
              setJustSaved(false);
            }
          }}
          onClose={() => setStudyPickerOpen(false)}
        />
      )}

      {/* Row 3: Notes Preview Button → Opens Fullscreen Unlimited Editor Modal */}
      <button
        type="button"
        onClick={() => {
          setSubjectDraft(subject);
          setSubjectModalOpen(true);
        }}
        className={`w-full px-2 py-1.5 rounded-lg border text-left flex items-center justify-between gap-1.5 transition-all cursor-pointer ${
          subject.trim()
            ? 'bg-amber-50/70 border-amber-300 text-slate-800 hover:border-amber-500'
            : 'bg-amber-50/35 border-amber-200/80 text-slate-400 hover:border-amber-400'
        }`}
        title={locked ? 'View full visit notes' : 'Open fullscreen notes editor'}
      >
        <span className="text-[11px] font-bold truncate flex-1">
          {subject.trim() ? subject : 'Notes...'}
        </span>
        <Maximize2 className="w-3 h-3 text-amber-600 shrink-0" />
      </button>

      {subjectModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[10150] bg-indigo-950/80 flex items-center justify-center p-0 sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSubjectModalOpen(false);
            }}
          >
            <div className="w-full h-[100dvh] sm:h-[92dvh] sm:max-w-4xl sm:rounded-3xl bg-[#faf6ee] border-0 sm:border-2 border-amber-400 shadow-2xl flex flex-col overflow-hidden animate-pop">
              {/* Royal Header */}
              <div className="bg-gradient-to-r from-rose-950 via-purple-950 to-indigo-950 px-4 sm:px-6 py-3.5 border-b-2 border-amber-400 flex items-center justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <h3 style={{ color: '#FFFFFF' }} className="text-base sm:text-lg font-extrabold truncate">
                    {memberName} — Visit Notes
                  </h3>
                  <p className="text-[11px] font-bold text-amber-200">
                    {weekLabel} · {subjectDraft.trim() ? `${subjectDraft.trim().split(/\s+/).length} words · ${subjectDraft.length} chars` : 'Unlimited writing'}
                    {locked ? ' · Read Only (Locked)' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSubjectModalOpen(false)}
                  className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Fullscreen Unlimited Writing Area */}
              <div className="flex-1 p-3 sm:p-5 flex flex-col min-h-0">
                <textarea
                  autoFocus={!locked}
                  readOnly={locked}
                  value={subjectDraft}
                  onChange={(e) => setSubjectDraft(e.target.value)}
                  placeholder="Write visit notes here (no limit)..."
                  className="w-full flex-1 p-4 rounded-2xl bg-white border-2 border-amber-300/80 focus:border-violet-500 text-sm sm:text-base font-semibold text-slate-800 leading-relaxed outline-none resize-none care-scroll shadow-inner"
                />
              </div>

              {/* Action Footer */}
              <div className="px-4 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white border-t-2 border-amber-400/60 flex items-center justify-between gap-2 shrink-0 flex-wrap">
                <button
                  type="button"
                  onClick={() => setSubjectModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold cursor-pointer"
                >
                  {locked ? 'Close' : 'Cancel'}
                </button>
                {!locked && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSubject(subjectDraft);
                        setSaveError(null);
                        setSubjectModalOpen(false);
                        if (!subjectDraft.trim()) {
                          void clearStampIfIncomplete({ subject: subjectDraft });
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-purple-100 hover:bg-purple-200 border border-purple-300 text-violet-900 text-xs font-extrabold cursor-pointer"
                    >
                      Done
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={async () => {
                        setSubject(subjectDraft);
                        const missing = getMissingParts(
                          v1,
                          v2,
                          v3,
                          unity,
                          studyKey,
                          studyLabel,
                          subjectDraft
                        );
                        const cleared =
                          !v1.trim() &&
                          !v2.trim() &&
                          !v3.trim() &&
                          !unity &&
                          !studyKey.trim() &&
                          !studyLabel.trim() &&
                          !subjectDraft.trim();
                        if (missing.length > 0 && !cleared) {
                          if (!subjectDraft.trim() && initSavedAt > 0) {
                            await clearStampIfIncomplete({ subject: subjectDraft });
                          }
                          setSaveError(`Required to save: ${missing.join(' · ')}`);
                          setSubjectModalOpen(false);
                          return;
                        }
                        setSaving(true);
                        setSaveError(null);
                        try {
                          await onSave({
                            visitor1: v1.trim(),
                            visitor2: v2.trim(),
                            visitor3: v3.trim(),
                            unityVisit: unity,
                            subject: subjectDraft.trim(),
                            studySubjectKey: studyKey || undefined,
                            studySubjectLabel: studyLabel || undefined,
                            studyCategory: studyCat || undefined,
                            studySectionLabel: studySec || undefined,
                            studyDate: studyDate || undefined,
                            studyPreacherName: studyPreacher || undefined,
                            linkedStudyId: linkedStudyId || undefined,
                          });
                          if (missing.length === 0) {
                            setJustSaved(true);
                            window.setTimeout(() => setJustSaved(false), 2000);
                          } else {
                            setJustSaved(false);
                          }
                          setSubjectModalOpen(false);
                        } catch (err: unknown) {
                          const msg = err instanceof Error ? err.message : 'Save failed';
                          setSaveError(msg.replace('Firebase: ', ''));
                        } finally {
                          setSaving(false);
                        }
                      }}
                      className="care-btn-primary px-5 py-2 rounded-xl text-xs font-extrabold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5 text-amber-300" />
                      {saving ? 'Saving...' : 'Save Now'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Row 3: Save Button */}
      <button
        type="button"
        disabled={saving || locked}
        onClick={handleSave}
        className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1 transition-all disabled:opacity-50 ${
          locked ? 'cursor-not-allowed' : 'cursor-pointer'
        } ${
          justSaved
            ? 'bg-emerald-500 text-white'
            : !currentComplete && !allCleared
            ? 'bg-amber-100 border border-amber-400 text-amber-950'
            : isDirty
            ? 'bg-gradient-to-r from-rose-500 to-violet-500 text-white shadow-xs'
            : 'bg-purple-100 border border-purple-300 text-violet-800 hover:bg-purple-200'
        }`}
      >
        {justSaved ? (
          <>
            <Sparkles className="w-3 h-3" /> Saved!
          </>
        ) : (
          <>
            <Save className="w-3 h-3" /> {saving ? 'Saving...' : 'Save'}
          </>
        )}
      </button>

      {saveError && (
        <p className="text-[10px] font-extrabold text-rose-700 break-words">{saveError}</p>
      )}
      {!saveError && !currentComplete && !allCleared && (
        <p className="text-[9px] font-bold text-amber-800 text-center">
          Need: {currentMissing.join(' · ')}
        </p>
      )}
      {!saveError && savedLabel && (
        <p className="text-[10px] font-bold text-emerald-700 text-center">✓ Saved · {savedLabel}</p>
      )}
    </div>
  );
};
