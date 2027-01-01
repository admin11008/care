import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import type { MemberMonthRecord } from '../types/care';
import { computeAcademySummary, type AcademySummary } from '../utils/academies';
import { computeMemberStats, getDaysInMonth, getMonthWeeks } from '../utils/calendar';
import { computeHistoricalOrderMap, stripPrefixNum } from '../utils/ordering';
import { getMemberHierarchyFields, memberMatchesSearch } from '../utils/scope';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import { CuteSelect } from './CuteSelect';
import { StickyTableScroll } from './StickyTableScroll';
import { emitCareJump, emitOpenMemberProfile } from '../utils/careEvents';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { ViewModeBar, type ViewMode } from './ViewModeBar';
import { PaginationBar, usePagination } from './PaginationBar';
import { ArrowUpDown, Check, Compass, Phone, Search, Sparkles, X } from 'lucide-react';

interface MissionViewProps {
  scope: ScopeSelection;
  initialBucket?: string;
  requestedBucket?: { id: string; ts: number } | null;
}

interface MissionBucket {
  id: string;
  label: string;
  category: 'Worship' | 'Sabbath' | 'Tithe' | 'Preaching' | 'Visit' | 'Academy' | 'Study';
  pillClass: string;
  badgeClass: string;
  match: (
    stats: ReturnType<typeof computeMemberStats>,
    academy: AcademySummary,
    extra: { ssWeeks: number; studyCount: number }
  ) => boolean;
}

const MISSION_BUCKETS: MissionBucket[] = [
  {
    id: '0w',
    label: '0 Worship',
    category: 'Worship',
    pillClass: 'from-rose-500 to-pink-500',
    badgeClass: 'bg-rose-100 text-rose-800 border border-rose-400',
    match: (s) => s.attendanceTotal === 0,
  },
  {
    id: '1w',
    label: '1 Worship',
    category: 'Worship',
    pillClass: 'from-orange-500 to-amber-500',
    badgeClass: 'bg-orange-100 text-orange-800 border border-orange-400',
    match: (s) => s.attendanceTotal === 1,
  },
  {
    id: '2w',
    label: '2 Worship',
    category: 'Worship',
    pillClass: 'from-amber-500 to-yellow-500',
    badgeClass: 'bg-amber-100 text-amber-900 border border-amber-500',
    match: (s) => s.attendanceTotal === 2,
  },
  {
    id: '3w',
    label: '3 Worship',
    category: 'Worship',
    pillClass: 'from-teal-500 to-emerald-500',
    badgeClass: 'bg-teal-100 text-teal-800 border border-teal-500',
    match: (s) => s.attendanceTotal === 3,
  },
  {
    id: 'ss0',
    label: 'Sabbath School 0',
    category: 'Sabbath',
    pillClass: 'from-purple-600 to-violet-700',
    badgeClass: 'bg-purple-100 text-purple-900 border border-purple-400',
    match: (_s, _a, ex) => ex.ssWeeks === 0,
  },
  {
    id: 'tithe0',
    label: 'Tithe 0',
    category: 'Tithe',
    pillClass: 'from-pink-600 to-rose-600',
    badgeClass: 'bg-pink-100 text-pink-800 border border-pink-400',
    match: (s) => !s.tithePaidAny,
  },
  {
    id: 'p0',
    label: 'Preaching 0',
    category: 'Preaching',
    pillClass: 'from-slate-600 to-slate-700',
    badgeClass: 'bg-slate-200 text-slate-800 border border-slate-400',
    match: (s) => s.preachingTotalDays === 0,
  },
  {
    id: 'p1_4',
    label: 'Preaching 1~4',
    category: 'Preaching',
    pillClass: 'from-sky-500 to-blue-500',
    badgeClass: 'bg-sky-100 text-sky-800 border border-sky-400',
    match: (s) => s.preachingTotalDays >= 1 && s.preachingTotalDays <= 4,
  },
  {
    id: 'p5_8',
    label: 'Preaching 5~8',
    category: 'Preaching',
    pillClass: 'from-indigo-500 to-violet-500',
    badgeClass: 'bg-indigo-100 text-indigo-800 border border-indigo-400',
    match: (s) => s.preachingTotalDays >= 5 && s.preachingTotalDays <= 8,
  },
  {
    id: 'p9_12',
    label: 'Preaching 9~12',
    category: 'Preaching',
    pillClass: 'from-violet-500 to-purple-600',
    badgeClass: 'bg-violet-100 text-violet-800 border border-violet-400',
    match: (s) => s.preachingTotalDays >= 9 && s.preachingTotalDays <= 12,
  },
  {
    id: 'p12plus',
    label: 'Preaching 12+',
    category: 'Preaching',
    pillClass: 'from-emerald-500 to-green-600',
    badgeClass: 'bg-emerald-100 text-emerald-800 border border-emerald-500',
    match: (s) => s.preachingTotalDays > 12,
  },
  {
    id: 'visit0',
    label: 'Visit 0',
    category: 'Visit',
    pillClass: 'from-rose-500 to-orange-500',
    badgeClass: 'bg-rose-100 text-rose-800 border border-rose-400',
    match: (s) => !s.visitedAny,
  },
  {
    id: 'elohim0',
    label: 'Elohim 0%',
    category: 'Academy',
    pillClass: 'from-indigo-500 to-purple-500',
    badgeClass: 'bg-indigo-100 text-indigo-800 border border-indigo-400',
    match: (_s, a) => a.elohimChecks === 0,
  },
  {
    id: 'pacad0',
    label: 'P.Acad 0%',
    category: 'Academy',
    pillClass: 'from-teal-500 to-emerald-500',
    badgeClass: 'bg-teal-100 text-teal-800 border border-teal-500',
    match: (_s, a) => a.preachingChecks === 0,
  },
  {
    id: 'study0',
    label: 'Study 0%',
    category: 'Study',
    pillClass: 'from-indigo-950 via-purple-800 to-teal-700',
    badgeClass: 'bg-amber-100 text-amber-950 border border-amber-400',
    match: (_s, _a, ex) => ex.studyCount === 0,
  },
];

function countSsWeeks(rec: MemberMonthRecord | undefined, weeks: { weekKey: string }[]): number {
  if (!rec?.sabbathSchool) return 0;
  let c = 0;
  weeks.forEach((w) => {
    if (rec.sabbathSchool?.[w.weekKey]) c += 1;
  });
  return c;
}

export const MissionView: React.FC<MissionViewProps> = ({
  scope,
  initialBucket,
  requestedBucket,
}) => {
  const { careUser, monthKey, scopedHierarchy, fullHierarchy, recordsByMember, academiesByMember } = useCare();
  const [studyCountsByMember, setStudyCountsByMember] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!careUser || careUser.status === 'inactive') return;
    const unsub = onSnapshot(
      collection(db, 'studies'),
      (snap) => {
        const counts: Record<string, number> = {};
        snap.docs.forEach((d) => {
          const mid = (d.data() as { memberId?: string }).memberId;
          if (mid) counts[mid] = (counts[mid] || 0) + 1;
        });
        setStudyCountsByMember(counts);
      },
      () => {}
    );
    return () => unsub();
  }, [careUser]);

  const [selectedBucketId, setSelectedBucketId] = useState<string>(initialBucket || '0w');
  React.useEffect(() => {
    if (requestedBucket?.id) setSelectedBucketId(requestedBucket.id);
  }, [requestedBucket?.ts, requestedBucket?.id]);
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<'format' | 'asc' | 'desc'>('format');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [filterAge, setFilterAge] = useState('');
  const [filterGroup, setFilterGroup] = useState('');
  const [filterUnit, setFilterUnit] = useState('');
  const [filterOrder, setFilterOrder] = useState('');

  const { displayOrderById } = useMemo(
    () => computeHistoricalOrderMap(fullHierarchy.members),
    [fullHierarchy.members]
  );

  const weeks = useMemo(() => getMonthWeeks(monthKey), [monthKey]);
  const daysInMonth = useMemo(() => getDaysInMonth(monthKey), [monthKey]);

  const memberStats = useMemo(() => {
    const members = filterMembersByScope(scopedHierarchy.members, scope);
    return members.map((member) => {
      const rec = recordsByMember[member.id];
      return {
        member,
        stats: computeMemberStats(rec, weeks, daysInMonth),
        academy: computeAcademySummary(academiesByMember[member.id]),
        extra: {
          ssWeeks: countSsWeeks(rec, weeks),
          studyCount: studyCountsByMember[member.id] || 0,
        },
      };
    });
  }, [scopedHierarchy.members, scope, recordsByMember, academiesByMember, weeks, daysInMonth, studyCountsByMember]);

  const bucketCounts = useMemo(() => {
    const map: Record<string, number> = {};
    MISSION_BUCKETS.forEach((b) => {
      map[b.id] = memberStats.filter((x) => b.match(x.stats, x.academy, x.extra)).length;
    });
    return map;
  }, [memberStats]);

  const activeBucket =
    MISSION_BUCKETS.find((b) => b.id === selectedBucketId) || MISSION_BUCKETS[0];

  const activeList = useMemo(() => {
    let list = memberStats.filter((x) => activeBucket.match(x.stats, x.academy, x.extra));
    if (search.trim()) {
      list = list.filter(({ member }) => memberMatchesSearch(member, search, fullHierarchy));
    }
    if (filterAge || filterGroup || filterUnit || filterOrder.trim()) {
      list = list.filter(({ member }) => {
        const f = getMemberHierarchyFields(member, fullHierarchy);
        if (filterAge && f.age !== filterAge) return false;
        if (filterGroup && stripPrefixNum(f.group) !== filterGroup) return false;
        if (filterUnit && stripPrefixNum(f.unit) !== filterUnit) return false;
        if (filterOrder.trim() && String(displayOrderById[member.id] ?? '') !== filterOrder.trim())
          return false;
        return true;
      });
    }
    if (sortOrder === 'format') return list;
    return [...list].sort((a, b) =>
      sortOrder === 'asc'
        ? a.member.name.localeCompare(b.member.name)
        : b.member.name.localeCompare(a.member.name)
    );
  }, [memberStats, activeBucket, search, filterAge, filterGroup, filterUnit, filterOrder, sortOrder, fullHierarchy, displayOrderById]);

  const missionResetKey = `${scope.projectId}|${scope.areaId}|${scope.ageId}|${scope.groupId}|${scope.unitId}|${selectedBucketId}|${search}|${filterAge}|${filterGroup}|${filterUnit}|${filterOrder}|${sortOrder}`;
  const pagination = usePagination(activeList, 50, missionResetKey);

  const bucketFilterOptions = useMemo(() => {
    const base = memberStats.filter((x) => activeBucket.match(x.stats, x.academy, x.extra));
    const ages = new Set<string>();
    const groups = new Set<string>();
    const units = new Set<string>();
    base.forEach(({ member }) => {
      const f = getMemberHierarchyFields(member, fullHierarchy);
      if (f.age !== '—') ages.add(f.age);
      if (f.group !== '—') groups.add(stripPrefixNum(f.group));
      if (f.unit !== '—') units.add(stripPrefixNum(f.unit));
    });
    const nat = (arr: string[]) => arr.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return { ages: Array.from(ages), groups: nat(Array.from(groups)), units: nat(Array.from(units)) };
  }, [memberStats, activeBucket, fullHierarchy]);

  const allSelected = activeList.length > 0 && activeList.every((x) => selectedIds.has(x.member.id));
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
    else setSelectedIds(new Set(activeList.map((x) => x.member.id)));
  };

  const totalMembers = Math.max(1, memberStats.length);

  return (
    <div className="space-y-4">
      {/* Mission Banner */}
      <div className="care-card rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-rose-500 via-pink-500 to-violet-500 text-white flex items-center justify-center shadow-md shadow-pink-200">
            <Compass className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-800 flex items-center gap-1.5">
              Mission Care Lists
              <Sparkles className="w-4 h-4 text-amber-500" />
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              Tap any category below to view members for care follow-up
            </p>
          </div>
        </div>
        <ViewModeBar value={viewMode} onChange={setViewMode} />
      </div>

      {/* Mission Category Cards (Compact balanced grid: 3 rows of 5 on PC!) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5">
        {MISSION_BUCKETS.map((b) => {
          const isSelected = b.id === activeBucket.id;
          const count = bucketCounts[b.id] ?? 0;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => setSelectedBucketId(b.id)}
              className={`rounded-xl px-2.5 py-2 text-left transition-all cursor-pointer border-[1.5px] ${
                isSelected
                  ? `bg-gradient-to-br ${b.pillClass} text-white border-transparent shadow-md scale-[1.02]`
                  : 'care-card border-white hover:border-pink-200 text-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`text-[9px] font-extrabold uppercase tracking-wider truncate ${
                    isSelected ? 'text-white/95' : 'text-slate-600'
                  }`}
                >
                  {b.category}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-extrabold animate-mission-blink ${
                    isSelected ? 'bg-black/25 border border-white/60 text-white' : b.badgeClass
                  }`}
                >
                  {count}
                </span>
              </div>
              <p className="text-xs font-extrabold mt-0.5 truncate">{b.label}</p>
            </button>
          );
        })}
      </div>

      {/* SUMMARY VIEW (All 10 Buckets Bar Chart) */}
      {viewMode === 'summary' ? (
        <div className="care-card rounded-3xl p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-slate-800">All Mission Lists Overview</h3>
          <div className="space-y-2.5">
            {MISSION_BUCKETS.map((b) => {
              const cnt = bucketCounts[b.id] ?? 0;
              const pct = Math.round((cnt / totalMembers) * 100);
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    setSelectedBucketId(b.id);
                    setViewMode('list');
                  }}
                  className="w-full text-left space-y-1 group cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span className="text-slate-800 group-hover:text-pink-600">{b.label}</span>
                    <span className="text-slate-700">
                      {cnt} <span className="text-[10px] text-slate-500 font-bold">({pct}%)</span>
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 border border-slate-300/70 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${b.pillClass} transition-all duration-500`}
                      style={{ width: `${Math.max(pct, cnt > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* Active List Panel (Grid / List / Table) */
        <div className="care-card rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <span
                className={`px-3 py-1 rounded-xl bg-gradient-to-r ${activeBucket.pillClass} text-white text-xs font-extrabold`}
              >
                {activeBucket.label}
              </span>
              <span className="text-xs font-bold text-slate-500">
                {activeList.length} member{activeList.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name / Life No..."
                  className="w-full sm:w-48 pl-9 pr-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-pink-400"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  setSortOrder((s) => (s === 'format' ? 'asc' : s === 'asc' ? 'desc' : 'format'))
                }
                className="px-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-bold text-slate-700 flex items-center gap-1 cursor-pointer"
              >
                <ArrowUpDown className="w-3.5 h-3.5 text-violet-500" />
                {sortOrder === 'format' ? 'Format' : sortOrder === 'asc' ? 'A→Z' : 'Z→A'}
              </button>
            </div>
          </div>

          {activeList.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-xs font-bold">
              No members in "{activeBucket.label}" for the current scope.
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
              {pagination.pageItems.map(({ member, stats, academy }) => (
                <div
                  key={member.id}
                  className="rounded-2xl bg-white border border-purple-100 p-3.5 flex items-start justify-between gap-2 hover:border-pink-200 transition-all"
                >
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => emitOpenMemberProfile(member)}
                      className="text-sm font-extrabold text-slate-800 hover:text-violet-700 hover:underline text-left truncate max-w-full block cursor-pointer"
                      title={`Open full profile for ${member.name}`}
                    >
                      {member.name}
                    </button>
                    <MemberHierarchyBadges member={member} hierarchy={fullHierarchy} compact />
                    <div className="flex flex-wrap gap-1 mt-2">
                      <button
                        type="button"
                        onClick={() => emitCareJump('input', 'attendance')}
                        className="px-2 py-0.5 rounded-lg bg-pink-50 hover:bg-pink-100 border border-pink-200 text-pink-800 text-[10px] font-extrabold cursor-pointer transition-colors"
                        title="Open Attendance Input"
                      >
                        W:{stats.attendanceTotal}
                      </button>
                      <button
                        type="button"
                        onClick={() => emitCareJump('input', 'tithe')}
                        className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg border text-[10px] font-extrabold cursor-pointer transition-colors ${
                          stats.tithePaidAny
                            ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-400 text-emerald-800'
                            : 'bg-rose-50 hover:bg-rose-100 border-rose-400 text-rose-700'
                        }`}
                        title="Open Tithe Input"
                      >
                        T:
                        {stats.tithePaidAny ? (
                          <Check className="w-3 h-3 stroke-[3]" />
                        ) : (
                          <X className="w-3 h-3 stroke-[3]" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => emitCareJump('input', 'preaching')}
                        className="px-2 py-0.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-[10px] font-extrabold cursor-pointer transition-colors"
                        title="Open Preaching Input"
                      >
                        P:{stats.preachingTotalDays}d
                      </button>
                      <button
                        type="button"
                        onClick={() => emitCareJump('input', 'visit')}
                        className="px-2 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-[10px] font-extrabold cursor-pointer transition-colors"
                        title="Open Visit Input"
                      >
                        V:{stats.visitsCount}
                      </button>
                      <button
                        type="button"
                        onClick={() => emitCareJump('input', 'elohim')}
                        className="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[10px] font-extrabold cursor-pointer transition-colors"
                        title="Open Elohim Academy Input"
                      >
                        EA:{academy.elohimPct}%
                      </button>
                      <button
                        type="button"
                        onClick={() => emitCareJump('input', 'preaching_academy')}
                        className="px-2 py-0.5 rounded-lg bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-[10px] font-extrabold cursor-pointer transition-colors"
                        title="Open Preaching Academy Input"
                      >
                        PA:{academy.preachingPct}%
                      </button>
                    </div>
                  </div>

                  {member.phone && (
                    <a
                      href={`tel:${member.phone}`}
                      className="p-2 rounded-xl bg-emerald-50 text-emerald-600 hover:bg-emerald-100 shrink-0"
                      title={`Call ${member.phone}`}
                    >
                      <Phone className="w-4 h-4" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          ) : viewMode === 'list' ? (
            <div className="divide-y divide-purple-50 rounded-2xl bg-white border border-purple-100 overflow-hidden">
              {pagination.pageItems.map(({ member, stats }) => (
                <div
                  key={member.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-pink-50/40"
                >
                  <div className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => emitOpenMemberProfile(member)}
                      className="text-sm font-extrabold text-slate-800 hover:text-violet-700 hover:underline text-left truncate max-w-full block cursor-pointer"
                      title={`Open full profile for ${member.name}`}
                    >
                      {member.name}
                    </button>
                    <MemberHierarchyBadges member={member} hierarchy={fullHierarchy} compact />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => emitCareJump('input', 'attendance')}
                      className="px-2 py-0.5 rounded-lg bg-pink-50 hover:bg-pink-100 text-pink-700 text-[10px] font-extrabold cursor-pointer"
                      title="Open Attendance Input"
                    >
                      W:{stats.attendanceTotal}
                    </button>
                    <button
                      type="button"
                      onClick={() => emitCareJump('input', 'tithe')}
                      className={`p-1 rounded-full cursor-pointer ${
                        stats.tithePaidAny
                          ? 'bg-emerald-100 text-emerald-600'
                          : 'bg-rose-100 text-rose-600'
                      }`}
                      title="Open Tithe Input"
                    >
                      {stats.tithePaidAny ? (
                        <Check className="w-3 h-3 stroke-[3]" />
                      ) : (
                        <X className="w-3 h-3 stroke-[3]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => emitCareJump('input', 'preaching')}
                      className="px-2 py-0.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 text-[10px] font-extrabold cursor-pointer"
                      title="Open Preaching Input"
                    >
                      P:{stats.preachingTotalDays}d
                    </button>
                    {member.phone && (
                      <a
                        href={`tel:${member.phone}`}
                        className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <StickyTableScroll className="rounded-2xl border border-purple-200 bg-white">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 text-amber-50 font-extrabold border-b-2 border-amber-400/70">
                    <th className="sticky left-0 z-20 bg-indigo-950 px-2.5 py-2.5 text-center w-9">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={toggleSelectAll}
                        className="w-3.5 h-3.5 accent-amber-400 cursor-pointer"
                      />
                    </th>
                    <th className="sticky left-9 z-10 bg-indigo-950 px-3 py-2.5 text-left">
                      Member
                    </th>
                    <th className="px-2 py-2.5 text-left">Main Zion</th>
                    <th className="px-2 py-2.5 text-left">Zion</th>
                    <th className="px-2 py-2.5 text-center">Age</th>
                    <th className="px-2 py-2.5 text-center">Group</th>
                    <th className="px-2 py-2.5 text-center">Unit</th>
                    <th className="px-2 py-2.5 text-center">Order</th>
                    <th className="px-2 py-2.5 text-center">Worship</th>
                    <th className="px-2 py-2.5 text-center">Tithe</th>
                    <th className="px-2 py-2.5 text-center">Preaching</th>
                    <th className="px-2 py-2.5 text-center">Visit</th>
                    <th className="px-2 py-2.5 text-center">Elohim</th>
                    <th className="px-2 py-2.5 text-center">P.Acad</th>
                    <th className="px-2 py-2.5 text-center">Phone</th>
                  </tr>
                  <tr className="bg-purple-50 border-b border-purple-200">
                    <th className="sticky left-0 z-20 bg-purple-50 px-1 py-1 text-center text-[9px] font-extrabold text-violet-700">
                      {selectedIds.size > 0 ? selectedIds.size : ''}
                    </th>
                    <th className="sticky left-9 z-10 bg-purple-50 px-2 py-1">
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search..."
                        className="w-full px-1.5 py-0.5 rounded bg-white border border-purple-300 text-[10px] font-bold outline-none"
                      />
                    </th>
                    <th className="px-1 py-1" />
                    <th className="px-1 py-1" />
                    <th className="px-1 py-1">
                      <CuteSelect
                        value={filterAge}
                        onChange={setFilterAge}
                        tone="sky"
                        size="xs"
                        align="center"
                        menuTitle="Filter Age"
                        className="w-full"
                        options={[
                          { value: '', label: 'All' },
                          ...bucketFilterOptions.ages.map((a) => ({ value: a, label: a })),
                        ]}
                      />
                    </th>
                    <th className="px-1 py-1">
                      <CuteSelect
                        value={filterGroup}
                        onChange={setFilterGroup}
                        tone="amber"
                        size="xs"
                        align="center"
                        menuTitle="Filter Group"
                        className="w-full"
                        options={[
                          { value: '', label: 'All' },
                          ...bucketFilterOptions.groups.map((g) => ({
                            value: g,
                            label: g,
                            sublabel: `Group ${g}`,
                          })),
                        ]}
                      />
                    </th>
                    <th className="px-1 py-1">
                      <CuteSelect
                        value={filterUnit}
                        onChange={setFilterUnit}
                        tone="emerald"
                        size="xs"
                        align="center"
                        menuTitle="Filter Unit"
                        className="w-full"
                        options={[
                          { value: '', label: 'All' },
                          ...bucketFilterOptions.units.map((u) => ({
                            value: u,
                            label: u,
                            sublabel: `Unit ${u}`,
                          })),
                        ]}
                      />
                    </th>
                    <th className="px-1 py-1">
                      <input
                        type="number"
                        min={1}
                        value={filterOrder}
                        onChange={(e) => setFilterOrder(e.target.value)}
                        placeholder="No"
                        className="w-12 mx-auto block px-1 py-0.5 rounded bg-white border border-purple-300 text-[10px] font-bold text-center outline-none"
                      />
                    </th>
                    <th colSpan={7} className="px-2 py-1 text-right">
                      {(filterAge || filterGroup || filterUnit || filterOrder || search) && (
                        <button
                          type="button"
                          onClick={() => {
                            setFilterAge('');
                            setFilterGroup('');
                            setFilterUnit('');
                            setFilterOrder('');
                            setSearch('');
                          }}
                          className="px-2 py-0.5 rounded bg-rose-100 border border-rose-400 text-rose-800 text-[10px] font-extrabold cursor-pointer"
                        >
                          Clear Filters
                        </button>
                      )}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pagination.pageItems.map(({ member, stats, academy }, rowIdx) => {
                    const f = getMemberHierarchyFields(member, fullHierarchy);
                    const checked = selectedIds.has(member.id);
                    const shownOrder = displayOrderById[member.id];
                    return (
                      <tr
                        key={member.id}
                        className={`border-b border-purple-50 hover:bg-pink-50/30 ${
                          checked ? 'bg-amber-50/60' : ''
                        }`}
                      >
                        <td className="sticky left-0 z-20 bg-white px-1.5 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => toggleSelect(member.id)}
                            title={checked ? 'Selected (click to unselect)' : 'Click to select'}
                            className={`min-w-[22px] h-5 px-1 mx-auto rounded-md text-[10px] font-extrabold tabular-nums flex items-center justify-center cursor-pointer border transition-all ${
                              checked
                                ? 'bg-amber-400 border-amber-500 text-indigo-950 shadow-xs'
                                : 'bg-purple-50 border-purple-200 text-indigo-900 hover:border-amber-400'
                            }`}
                          >
                            {pagination.startIdx + rowIdx + 1}
                          </button>
                        </td>
                        <td className="sticky left-9 z-10 bg-white px-3 py-2 font-extrabold text-slate-800 whitespace-nowrap sticky-col-shadow">
                          <button
                            type="button"
                            onClick={() => emitOpenMemberProfile(member)}
                            className="hover:text-violet-700 hover:underline text-left cursor-pointer"
                            title={`Open full profile for ${member.name}`}
                          >
                            {member.name}
                          </button>
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          <span className="px-1.5 py-0.5 rounded bg-pink-50 border border-pink-200 text-pink-800 font-bold text-[11px]">
                            {f.project}
                          </span>
                        </td>
                        <td className="px-2 py-2 whitespace-nowrap">
                          <span className="px-1.5 py-0.5 rounded bg-violet-50 border border-violet-200 text-violet-800 font-bold text-[11px]">
                            {f.area}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-center whitespace-nowrap">
                          <span
                            className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-300 text-sky-900 font-extrabold text-[11px]"
                            title={f.ageFull}
                          >
                            {f.age}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-center whitespace-nowrap">
                          <span
                            className="px-2 py-0.5 rounded bg-amber-50 border border-amber-400 text-amber-900 font-extrabold text-[11px]"
                            title={f.groupFull !== f.group ? `${f.groupFull} (${f.group})` : f.groupFull}
                          >
                            {stripPrefixNum(f.group)}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-center whitespace-nowrap">
                          <span
                            className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-400 text-emerald-900 font-extrabold text-[11px]"
                            title={f.unitFull !== f.unit ? `${f.unitFull} (${f.unit})` : f.unitFull}
                          >
                            {stripPrefixNum(f.unit)}
                          </span>
                        </td>
                        <td className="px-2 py-2 text-center font-extrabold text-sky-800">
                          {shownOrder || '—'}
                        </td>
                        <td className="px-2 py-2.5 text-center font-extrabold text-pink-600">
                          {stats.attendanceTotal}
                        </td>
                        <td className="px-2 py-2.5 text-center">
                          {stats.tithePaidAny ? (
                            <Check className="w-4 h-4 text-emerald-600 stroke-[3] mx-auto" />
                          ) : (
                            <X className="w-4 h-4 text-rose-600 stroke-[3] mx-auto" />
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-center font-extrabold text-sky-600">
                          {stats.preachingTotalDays}d
                        </td>
                        <td className="px-2 py-2.5 text-center font-extrabold text-rose-600">
                          {stats.visitsCount}
                        </td>
                        <td className="px-2 py-2.5 text-center font-extrabold text-indigo-600">
                          {academy.elohimPct}%
                        </td>
                        <td className="px-2 py-2.5 text-center font-extrabold text-teal-600">
                          {academy.preachingPct}%
                        </td>
                        <td className="px-2 py-2.5 text-center">
                          {member.phone ? (
                            <a
                              href={`tel:${member.phone}`}
                              className="text-emerald-600 font-bold hover:underline"
                            >
                              {member.phone}
                            </a>
                          ) : (
                            <span className="text-slate-500 font-bold">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </StickyTableScroll>
          )}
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
    </div>
  );
};
