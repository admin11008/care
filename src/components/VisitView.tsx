import React, { useEffect, useMemo, useState } from 'react';
import { useCare } from '../context/CareContext';
import { saveVisitWeek } from '../services/careService';
import type { HierarchyState, Member, VisitWeekEntry } from '../types/care';
import { computeMemberStats, getDaysInMonth, getMonthWeeks } from '../utils/calendar';
import { getMemberHierarchyFields, memberMatchesSearch } from '../utils/scope';
import { computeHistoricalOrderMap, getAgeOrderIndex, stripPrefixNum } from '../utils/ordering';
import { EMPTY_MINI_FILTER, HierarchyFilterBar, type MiniHierarchyFilter } from './HierarchyFilterBar';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import { MemberSearchPicker } from './MemberSearchPicker';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { LeaderInputAccessBadge } from './InputWindowControl';
import { getWeekEditStatus } from '../utils/inputWindow';
import { CuteSelect } from './CuteSelect';
import { StickyTableScroll } from './StickyTableScroll';
import { emitOpenMemberProfile } from '../utils/careEvents';
import { ViewModeBar, type ViewMode } from './ViewModeBar';
import { PaginationBar, usePagination } from './PaginationBar';
import {
  ArrowUpDown,
  Check,
  Filter,
  HeartHandshake,
  Home,
  Save,
  Search,
  Sparkles,
} from 'lucide-react';

interface VisitViewProps {
  scope: ScopeSelection;
}

type VisitFilter = 'all' | 'visited' | 'not_visited' | 'unity';
type SortBy = 'format' | 'name_asc' | 'name_desc' | 'visits_desc';

export const VisitView: React.FC<VisitViewProps> = ({ scope }) => {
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

  const { displayOrderById } = useMemo(
    () => computeHistoricalOrderMap(fullHierarchy.members),
    [fullHierarchy.members]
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

  return (
    <div className="space-y-2">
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
          <div className="relative flex-1 min-w-[130px] max-w-[190px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name / Life No..."
              className="w-full pl-7 pr-2 py-1 rounded-lg bg-white border border-purple-100 text-[11px] font-semibold outline-none focus:border-rose-400"
            />
          </div>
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
                  pagination.pageItems.map(({ member, record, stats }) => (
                    <tr
                      key={member.id}
                      className="border-b-2 border-purple-100 hover:bg-rose-50/20 align-top"
                    >
                      <td className="sticky left-0 z-20 bg-white px-3 py-3 border-r border-purple-100 sticky-col-shadow">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(member.id)}
                            onChange={() => toggleSelect(member.id)}
                            className="w-3.5 h-3.5 accent-amber-500 cursor-pointer shrink-0"
                          />
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => emitOpenMemberProfile(member)}
                              className="font-extrabold text-slate-800 hover:text-violet-700 hover:underline text-left truncate max-w-[115px] sm:max-w-[138px] block cursor-pointer"
                              title={`Open full profile for ${member.name}`}
                            >
                              {member.name}
                            </button>
                            <p className="text-[10px] font-bold text-slate-500 truncate max-w-[115px] sm:max-w-[138px]">
                              {(() => {
                                const f = getMemberHierarchyFields(member, fullHierarchy);
                                const ord = displayOrderById[member.id];
                                return `${f.age} · ${stripPrefixNum(f.group)} · ${stripPrefixNum(f.unit)}${ord ? ` · #${ord}` : ''}`;
                              })()}
                            </p>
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
    </div>
  );
};

interface VisitWeekBoxProps {
  initial?: VisitWeekEntry;
  mainZionMembers: Member[];
  hierarchy: HierarchyState;
  locked?: boolean;
  lockReason?: string;
  onSave: (entry: VisitWeekEntry) => Promise<void>;
}

const VisitWeekBox: React.FC<VisitWeekBoxProps> = ({
  initial,
  mainZionMembers,
  hierarchy,
  locked = false,
  lockReason,
  onSave,
}) => {
  const initV1 = initial?.visitor1 || '';
  const initV2 = initial?.visitor2 || '';
  const initV3 = initial?.visitor3 || '';
  const initUnity = Boolean(initial?.unityVisit);
  const initSubject = initial?.subject || '';
  const initSavedAt = initial?.savedAt || 0;

  const [v1, setV1] = useState(initV1);
  const [v2, setV2] = useState(initV2);
  const [v3, setV3] = useState(initV3);
  const [unity, setUnity] = useState(initUnity);
  const [subject, setSubject] = useState(initSubject);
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
  }, [initV1, initV2, initV3, initUnity, initSubject, initSavedAt]);

  const isDirty =
    v1 !== initV1 ||
    v2 !== initV2 ||
    v3 !== initV3 ||
    unity !== initUnity ||
    subject !== initSubject;

  const handleSave = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await onSave({
        visitor1: v1.trim(),
        visitor2: v2.trim(),
        visitor3: v3.trim(),
        unityVisit: unity,
        subject: subject.trim(),
      });
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 2000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      setSaveError(msg.replace('Firebase: ', ''));
    } finally {
      setSaving(false);
    }
  };

  const savedLabel = initSavedAt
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
            onSelect={(m) => setV1(m ? m.name : '')}
            members={mainZionMembers}
            hierarchy={hierarchy}
            tone="pink"
            placeholder="Visitor 1..."
          />
          <MemberSearchPicker
            value={v2}
            disabled={locked}
            onSelect={(m) => setV2(m ? m.name : '')}
            members={mainZionMembers}
            hierarchy={hierarchy}
            tone="violet"
            placeholder="Visitor 2..."
          />
          <MemberSearchPicker
            value={v3}
            disabled={locked}
            onSelect={(m) => setV3(m ? m.name : '')}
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
          onClick={() => !locked && setUnity((u) => !u)}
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

      {/* Row 2: Unlimited Subject Textarea (auto-expands, no character limit) */}
      <textarea
        rows={1}
        disabled={locked}
        value={subject}
        onChange={(e) => {
          setSubject(e.target.value);
          e.target.style.height = 'auto';
          e.target.style.height = `${e.target.scrollHeight}px`;
        }}
        ref={(el) => {
          if (el) {
            el.style.height = 'auto';
            el.style.height = `${el.scrollHeight}px`;
          }
        }}
        placeholder="Subject (unlimited writing)..."
        className="w-full px-2 py-1.5 rounded-lg bg-amber-50/40 border border-amber-100 text-[11px] font-bold text-slate-700 outline-none focus:border-amber-400 disabled:bg-slate-100 disabled:text-slate-500 resize-y min-h-[30px] leading-snug"
      />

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
      {!saveError && savedLabel && (
        <p className="text-[10px] font-bold text-emerald-700 text-center">✓ Saved · {savedLabel}</p>
      )}
    </div>
  );
};
