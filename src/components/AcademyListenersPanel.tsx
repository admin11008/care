import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  AcademySlotKey,
  HierarchyState,
  Member,
  MemberAcademyRecord,
} from '../types/care';
import type { AcademySectionDef } from '../utils/academies';
import { getMemberHierarchyFields, memberMatchesSearch } from '../utils/scope';
import { getAgeOrderIndex, stripPrefixNum } from '../utils/ordering';
import { emitOpenMemberProfile } from '../utils/careEvents';
import { MemberAvatar } from './MemberAvatar';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import { CompactSearch } from './CompactSearch';
import { CuteSelect } from './CuteSelect';
import {
  EMPTY_MINI_FILTER,
  HierarchyFilterBar,
  type MiniHierarchyFilter,
} from './HierarchyFilterBar';
import { PaginationBar, usePagination } from './PaginationBar';
import { StickyTableScroll } from './StickyTableScroll';
import { ArrowUpDown, Award, Filter, Headphones, X } from 'lucide-react';

const LISTENER_SLOTS: { key: AcademySlotKey; short: string; cls: string }[] = [
  { key: 'm1', short: 'M1', cls: 'bg-pink-100 border-pink-300 text-pink-900' },
  { key: 'm2', short: 'M2', cls: 'bg-violet-100 border-violet-300 text-violet-900' },
  { key: 'm3', short: 'M3', cls: 'bg-sky-100 border-sky-300 text-sky-900' },
];

export interface ListenerLogEntry {
  id: string;
  presenter: Member;
  secId: string;
  secShort: string;
  secLabel: string;
  itemKey: string;
  itemLabel: string;
  slotKey: AcademySlotKey;
  slotShort: string;
  checkedAt: number;
}

export interface ListenerMemberRow {
  member: Member;
  totalListens: number;
  m1Count: number;
  m2Count: number;
  m3Count: number;
  uniqueSubjects: number;
  totalSubjects: number;
  pct: number;
  presentersCount: number;
  secUnique: Record<string, number>;
  lastLog?: ListenerLogEntry;
  logs: ListenerLogEntry[];
}

function normName(s?: string): string {
  return (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function formatStamp(ts?: number | null): string {
  if (!ts) return '';
  return new Date(ts).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function computeListenerStats(
  mode: 'elohim' | 'preachingAcademy',
  scopedMembers: Member[],
  allMembers: Member[],
  academiesByMember: Record<string, MemberAcademyRecord>,
  sections: AcademySectionDef[]
): {
  rows: ListenerMemberRow[];
  activeListeners: number;
  totalListens: number;
  avgPct: number;
  topListener: ListenerMemberRow | null;
} {
  const totalSubjects = sections.reduce((sum, s) => sum + s.items.length, 0);
  const itemMeta = new Map<string, { secId: string; secShort: string; secLabel: string; label: string }>();
  sections.forEach((sec) => {
    sec.items.forEach((it) => {
      itemMeta.set(it.key, {
        secId: sec.id,
        secShort: sec.shortLabel,
        secLabel: sec.label,
        label: it.label,
      });
    });
  });

  // Collect listener events indexed by normalized listener name
  const logsByNormName = new Map<string, ListenerLogEntry[]>();
  const allMembersById = new Map<string, Member>();
  allMembers.forEach((m) => allMembersById.set(m.id, m));

  Object.entries(academiesByMember).forEach(([presenterId, rec]) => {
    const presenter = allMembersById.get(presenterId);
    if (!presenter || presenter.deleted) return;
    const map = mode === 'elohim' ? rec?.elohim : rec?.preachingAcademy;
    if (!map) return;

    Object.entries(map).forEach(([itemKey, slots]) => {
      if (!slots) return;
      const meta = itemMeta.get(itemKey);
      if (!meta) return;
      LISTENER_SLOTS.forEach((slot) => {
        const sd = slots[slot.key];
        if (!sd?.checked || !sd.name?.trim()) return;
        const key = normName(sd.name);
        if (!key) return;
        const arr = logsByNormName.get(key) || [];
        arr.push({
          id: `${presenterId}_${itemKey}_${slot.key}`,
          presenter,
          secId: meta.secId,
          secShort: meta.secShort,
          secLabel: meta.secLabel,
          itemKey,
          itemLabel: meta.label,
          slotKey: slot.key,
          slotShort: slot.short,
          checkedAt: sd.checkedAt || rec?.updatedAt || 0,
        });
        logsByNormName.set(key, arr);
      });
    });
  });

  let activeListeners = 0;
  let grandTotalListens = 0;
  let sumPct = 0;
  let topListener: ListenerMemberRow | null = null;

  const rows: ListenerMemberRow[] = scopedMembers.map((member) => {
    const logs = (logsByNormName.get(normName(member.name)) || [])
      .slice()
      .sort((a, b) => b.checkedAt - a.checkedAt);

    let m1Count = 0;
    let m2Count = 0;
    let m3Count = 0;
    const uniqueSubjSet = new Set<string>();
    const presenterSet = new Set<string>();
    const secUniqueSets: Record<string, Set<string>> = {};

    logs.forEach((l) => {
      if (l.slotKey === 'm1') m1Count += 1;
      else if (l.slotKey === 'm2') m2Count += 1;
      else if (l.slotKey === 'm3') m3Count += 1;
      uniqueSubjSet.add(l.itemKey);
      presenterSet.add(l.presenter.id);
      if (!secUniqueSets[l.secId]) secUniqueSets[l.secId] = new Set();
      secUniqueSets[l.secId].add(l.itemKey);
    });

    const secUnique: Record<string, number> = {};
    Object.entries(secUniqueSets).forEach(([secId, s]) => {
      secUnique[secId] = s.size;
    });

    const uniqueSubjects = uniqueSubjSet.size;
    const totalListens = logs.length;
    const pct = totalSubjects > 0 ? Math.round((uniqueSubjects / totalSubjects) * 100) : 0;

    if (totalListens > 0) activeListeners += 1;
    grandTotalListens += totalListens;
    sumPct += pct;

    const row: ListenerMemberRow = {
      member,
      totalListens,
      m1Count,
      m2Count,
      m3Count,
      uniqueSubjects,
      totalSubjects,
      pct,
      presentersCount: presenterSet.size,
      secUnique,
      lastLog: logs[0],
      logs,
    };

    if (
      totalListens > 0 &&
      (!topListener ||
        row.totalListens > topListener.totalListens ||
        (row.totalListens === topListener.totalListens && row.pct > topListener.pct))
    ) {
      topListener = row;
    }

    return row;
  });

  const avgPct = scopedMembers.length > 0 ? Math.round(sumPct / scopedMembers.length) : 0;

  return {
    rows,
    activeListeners,
    totalListens: grandTotalListens,
    avgPct,
    topListener,
  };
}

interface AcademyListenersPanelProps {
  title: string;
  gradClass: string;
  isElohim: boolean;
  sections: AcademySectionDef[];
  activeSectionId: string;
  fullHierarchy: HierarchyState;
  stats: ReturnType<typeof computeListenerStats>;
}

export const AcademyListenersPanel: React.FC<AcademyListenersPanelProps> = ({
  title,
  gradClass,
  isElohim,
  sections,
  activeSectionId,
  fullHierarchy,
  stats,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'zero' | 'p1_24' | 'p25_49' | 'p50_74' | 'p75_99' | 'p100'
  >('all');
  const [sortBy, setSortBy] = useState<
    'listens_desc' | 'listens_asc' | 'pct_desc' | 'pct_asc' | 'name_asc' | 'name_desc'
  >('listens_desc');
  const [hFilter, setHFilter] = useState<MiniHierarchyFilter>(EMPTY_MINI_FILTER);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [detailRow, setDetailRow] = useState<ListenerMemberRow | null>(null);

  const visibleSections = useMemo(
    () => (activeSectionId ? sections.filter((s) => s.id === activeSectionId) : sections),
    [sections, activeSectionId]
  );

  const filterOptions = useMemo(() => {
    const ages = new Set<string>();
    const groups = new Set<string>();
    const units = new Set<string>();
    stats.rows.forEach((r) => {
      const f = getMemberHierarchyFields(r.member, fullHierarchy);
      if (f.age !== '—') ages.add(f.age);
      if (f.group !== '—') groups.add(stripPrefixNum(f.group));
      if (f.unit !== '—') units.add(stripPrefixNum(f.unit));
    });
    const nat = (arr: string[]) =>
      arr.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return {
      ages: Array.from(ages).sort(
        (a, b) => getAgeOrderIndex({ name: a }) - getAgeOrderIndex({ name: b })
      ),
      groups: nat(Array.from(groups)),
      units: nat(Array.from(units)),
    };
  }, [stats.rows, fullHierarchy]);

  const filteredRows = useMemo(() => {
    let list = stats.rows;
    if (search.trim()) {
      list = list.filter((r) => memberMatchesSearch(r.member, search, fullHierarchy));
    }
    if (hFilter.age || hFilter.group || hFilter.unit) {
      list = list.filter((r) => {
        const f = getMemberHierarchyFields(r.member, fullHierarchy);
        if (hFilter.age && f.age !== hFilter.age) return false;
        if (hFilter.group && stripPrefixNum(f.group) !== hFilter.group) return false;
        if (hFilter.unit && stripPrefixNum(f.unit) !== hFilter.unit) return false;
        return true;
      });
    }
    if (statusFilter !== 'all') {
      list = list.filter((r) => {
        if (statusFilter === 'active') return r.totalListens > 0;
        if (statusFilter === 'zero') return r.totalListens === 0;
        if (statusFilter === 'p1_24') return r.pct >= 1 && r.pct <= 24;
        if (statusFilter === 'p25_49') return r.pct >= 25 && r.pct <= 49;
        if (statusFilter === 'p50_74') return r.pct >= 50 && r.pct <= 74;
        if (statusFilter === 'p75_99') return r.pct >= 75 && r.pct <= 99;
        if (statusFilter === 'p100') return r.pct === 100;
        return true;
      });
    }
    const sorted = [...list];
    if (sortBy === 'listens_desc')
      sorted.sort((a, b) => b.totalListens - a.totalListens || b.pct - a.pct || a.member.name.localeCompare(b.member.name));
    else if (sortBy === 'listens_asc')
      sorted.sort((a, b) => a.totalListens - b.totalListens || a.member.name.localeCompare(b.member.name));
    else if (sortBy === 'pct_desc')
      sorted.sort((a, b) => b.pct - a.pct || b.totalListens - a.totalListens);
    else if (sortBy === 'pct_asc')
      sorted.sort((a, b) => a.pct - b.pct || a.totalListens - b.totalListens);
    else if (sortBy === 'name_asc')
      sorted.sort((a, b) => a.member.name.localeCompare(b.member.name));
    else if (sortBy === 'name_desc')
      sorted.sort((a, b) => b.member.name.localeCompare(a.member.name));
    return sorted;
  }, [stats.rows, search, hFilter, statusFilter, sortBy, fullHierarchy]);

  const pagination = usePagination(
    filteredRows,
    50,
    `${title}|${activeSectionId}|${search}|${statusFilter}|${sortBy}|${hFilter.age}|${hFilter.group}|${hFilter.unit}`
  );

  const summary = useMemo(() => {
    let active = 0;
    let totalListens = 0;
    let sumPct = 0;
    const secSums: Record<string, number> = {};
    filteredRows.forEach((r) => {
      if (r.totalListens > 0) active += 1;
      totalListens += r.totalListens;
      sumPct += r.pct;
      Object.entries(r.secUnique).forEach(([k, v]) => {
        secSums[k] = (secSums[k] || 0) + v;
      });
    });
    return {
      count: filteredRows.length,
      active,
      totalListens,
      avgPct: filteredRows.length > 0 ? Math.round(sumPct / filteredRows.length) : 0,
      secSums,
    };
  }, [filteredRows]);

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

  return (
    <div className="space-y-2.5">
      {/* Listeners Summary Header Card */}
      <div className="care-card rounded-3xl p-3.5 space-y-2.5 border-2 border-amber-300/70">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl bg-gradient-to-br ${gradClass} border border-amber-300 text-amber-200 flex items-center justify-center shrink-0`}
            >
              <Headphones className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-indigo-950">
                {title} · Listeners Status &amp; Progress
              </h3>
              <p className="text-[10px] font-bold text-slate-600">
                Auto-tracked from every member selected in <strong>M1 / M2 / M3</strong> listener slots
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] border-l-indigo-900 text-[11px] font-black text-indigo-950 tabular-nums">
              Active: <span className="text-emerald-700">{stats.activeListeners}/{stats.rows.length}</span>
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] border-l-pink-600 text-[11px] font-black text-indigo-950 tabular-nums">
              Total Listens: <span className="text-pink-700">{stats.totalListens}</span>
            </span>
            <span className="px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] border-l-emerald-600 text-[11px] font-black text-indigo-950 tabular-nums">
              Avg Progress: <span className="text-emerald-700">{stats.avgPct}%</span>
            </span>
            {stats.topListener && (
              <span className="px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-400 text-[11px] font-black text-amber-950 inline-flex items-center gap-1">
                <Award className="w-3.5 h-3.5 text-amber-600" />
                Top: {stats.topListener.member.name} ({stats.topListener.totalListens})
              </span>
            )}
          </div>
        </div>

        <div className="h-1.5 rounded-full bg-purple-100 overflow-hidden">
          <div
            className={`h-full rounded-full bg-gradient-to-r ${gradClass} transition-all duration-500`}
            style={{ width: `${stats.avgPct}%` }}
          />
        </div>
      </div>

      {/* Control Bar */}
      <div className="care-card rounded-2xl p-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 flex-1">
          <CompactSearch
            value={search}
            onChange={setSearch}
            placeholder="Search listener name..."
            focusRingClass="focus:border-pink-400"
          />
          <div className="flex items-center gap-1">
            <Filter className="w-3 h-3 text-violet-600 hidden sm:block" />
            <CuteSelect
              value={statusFilter}
              onChange={(v) => setStatusFilter(v as typeof statusFilter)}
              tone="violet"
              size="xs"
              menuTitle="Listener Filter"
              options={[
                { value: 'all', label: 'All Members' },
                { value: 'active', label: 'Listened (≥1)' },
                { value: 'zero', label: 'Not Listened (0)' },
                { value: 'p1_24', label: '1% – 24%' },
                { value: 'p25_49', label: '25% – 49%' },
                { value: 'p50_74', label: '50% – 74%' },
                { value: 'p75_99', label: '75% – 99%' },
                { value: 'p100', label: '100% Complete' },
              ]}
            />
          </div>
          <div className="flex items-center gap-1">
            <ArrowUpDown className="w-3 h-3 text-amber-600" />
            <CuteSelect
              value={sortBy}
              onChange={(v) => setSortBy(v as typeof sortBy)}
              tone="amber"
              size="xs"
              menuTitle="Sort Listeners"
              options={[
                { value: 'listens_desc', label: 'Most Listened' },
                { value: 'listens_asc', label: 'Least Listened' },
                { value: 'pct_desc', label: 'Progress % High → Low' },
                { value: 'pct_asc', label: 'Progress % Low → High' },
                { value: 'name_asc', label: 'Name A → Z' },
                { value: 'name_desc', label: 'Name Z → A' },
              ]}
            />
          </div>
        </div>

        <HierarchyFilterBar
          value={hFilter}
          onChange={setHFilter}
          options={filterOptions}
          selectedCount={selectedIds.size}
          allSelected={allSelected}
          onToggleSelectAll={() => {
            if (allSelected) setSelectedIds(new Set());
            else setSelectedIds(new Set(filteredRows.map((r) => r.member.id)));
          }}
          onClearSelection={() => setSelectedIds(new Set())}
        />
      </div>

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

      {/* Listeners Sticky Table */}
      <div className="care-card rounded-3xl overflow-hidden">
        {filteredRows.length === 0 ? (
          <div className="py-12 text-center text-xs font-bold text-slate-500">
            No listener members match this filter.
          </div>
        ) : (
          <StickyTableScroll>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className={`bg-gradient-to-r ${gradClass} text-white`}>
                  <th
                    rowSpan={2}
                    style={{ width: '215px', minWidth: '215px', maxWidth: '215px', left: 0 }}
                    className="sticky z-40 px-2.5 py-2 text-left font-black border-b-2 border-r border-amber-400/70 bg-indigo-950"
                  >
                    <span style={{ color: '#FFFFFF' }} className="text-[11px]">
                      # · Listener ({filteredRows.length})
                    </span>
                  </th>
                  <th
                    rowSpan={2}
                    style={{ width: '132px', minWidth: '132px', maxWidth: '132px', left: '215px' }}
                    className="sticky z-40 px-2 py-2 text-center font-black border-b-2 border-r-2 border-r-amber-400 border-b-amber-400/70 bg-purple-950 sticky-col-shadow"
                  >
                    <div className="text-[10px] text-amber-200 leading-tight">Listener %</div>
                    <div className="text-[9px] text-amber-100/80 font-bold">Unique Subjects</div>
                  </th>
                  <th
                    rowSpan={2}
                    className="px-2 py-2 text-center font-black border-b-2 border-l border-white/20 bg-indigo-950 min-w-[90px]"
                  >
                    <div className="text-[10px] text-amber-200">Total Listens</div>
                    <div className="text-[9px] text-amber-100/80 font-bold">Presenters</div>
                  </th>
                  <th
                    rowSpan={2}
                    className="px-2 py-2 text-center font-black border-b-2 border-l border-white/20 bg-indigo-950 min-w-[125px]"
                  >
                    <span className="text-[10px] text-amber-200">Last Listened</span>
                  </th>
                  <th
                    colSpan={visibleSections.length}
                    className="px-2 py-1 text-center font-black text-[10px] text-amber-200 border-b border-l border-amber-400/50 bg-indigo-900"
                  >
                    Subjects Listened by Section ({visibleSections.length}) · Click row for history
                  </th>
                </tr>
                <tr className="bg-purple-50 text-indigo-950">
                  {visibleSections.map((sec) => (
                    <th
                      key={`lsh-${sec.id}`}
                      className={`px-1.5 py-1.5 text-center font-extrabold text-[10px] border-b-2 border-l border-purple-200 whitespace-nowrap min-w-[56px] ${
                        isElohim ? 'bg-indigo-50 text-indigo-950' : 'bg-teal-50 text-teal-950'
                      }`}
                      title={sec.label}
                    >
                      <div>{sec.shortLabel}</div>
                      <div className="text-[9px] opacity-70 tabular-nums">/{sec.items.length}</div>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-purple-100 bg-white">
                {pagination.pageItems.map((row, idx) => {
                  const rowNum = pagination.startIdx + idx + 1;
                  const checked = selectedIds.has(row.member.id);
                  return (
                    <tr
                      key={row.member.id}
                      onClick={() => setDetailRow(row)}
                      className={`group cursor-pointer transition-colors ${
                        checked ? 'bg-amber-50/70' : 'hover:bg-purple-50/40'
                      }`}
                    >
                      <td
                        style={{ width: '215px', minWidth: '215px', maxWidth: '215px', left: 0 }}
                        className={`sticky z-20 px-2.5 py-2 border-r border-purple-200 align-middle ${
                          checked ? 'bg-amber-50' : 'bg-white group-hover:bg-purple-50'
                        }`}
                      >
                        <div className="flex items-start gap-1.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => toggleSelect(row.member.id)}
                            className="w-3.5 h-3.5 mt-1 accent-amber-500 cursor-pointer shrink-0"
                          />
                          <span className="text-[10px] font-black text-slate-400 mt-1 tabular-nums w-5 shrink-0">
                            {rowNum}
                          </span>
                          <MemberAvatar name={row.member.name} photo={row.member.photo} size="xs" />
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                emitOpenMemberProfile(row.member);
                              }}
                              className="text-[11px] font-black text-indigo-950 hover:text-violet-700 hover:underline truncate block max-w-full text-left cursor-pointer leading-tight"
                            >
                              {row.member.name}
                            </button>
                            <div className="flex flex-wrap gap-1 mt-0.5 text-[9px] font-black tabular-nums">
                              <span className="px-1 rounded bg-pink-50 border border-pink-200 text-pink-800">
                                M1:{row.m1Count}
                              </span>
                              <span className="px-1 rounded bg-violet-50 border border-violet-200 text-violet-800">
                                M2:{row.m2Count}
                              </span>
                              <span className="px-1 rounded bg-sky-50 border border-sky-200 text-sky-800">
                                M3:{row.m3Count}
                              </span>
                            </div>
                            <MemberHierarchyBadges member={row.member} hierarchy={fullHierarchy} compact />
                          </div>
                        </div>
                      </td>

                      <td
                        style={{ width: '132px', minWidth: '132px', maxWidth: '132px', left: '215px' }}
                        className={`sticky z-20 px-2 py-2 border-r-2 border-r-amber-400 sticky-col-shadow align-middle ${
                          checked ? 'bg-amber-50' : 'bg-white group-hover:bg-purple-50'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-black tabular-nums">
                            <span className="text-indigo-950">
                              {row.uniqueSubjects}/{row.totalSubjects}
                            </span>
                            <span
                              className={
                                row.pct === 100
                                  ? 'text-emerald-700'
                                  : row.pct >= 50
                                  ? 'text-violet-700'
                                  : row.pct > 0
                                  ? 'text-amber-700'
                                  : 'text-slate-400'
                              }
                            >
                              {row.pct}%
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-purple-100 overflow-hidden border border-purple-200">
                            <div
                              className={`h-full rounded-full ${
                                row.pct === 100
                                  ? 'bg-emerald-500'
                                  : `bg-gradient-to-r ${gradClass}`
                              }`}
                              style={{ width: `${row.pct}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      <td className="px-2 py-1.5 border-l border-purple-100 text-center align-middle tabular-nums">
                        <div className="text-xs font-black text-pink-700">{row.totalListens}</div>
                        <div className="text-[9px] font-bold text-slate-500">
                          {row.presentersCount} member{row.presentersCount === 1 ? '' : 's'}
                        </div>
                      </td>

                      <td className="px-2 py-1.5 border-l border-purple-100 align-middle">
                        {row.lastLog ? (
                          <div>
                            <div className="text-[9px] font-black text-amber-950 tabular-nums">
                              {formatStamp(row.lastLog.checkedAt)}
                            </div>
                            <div className="text-[9px] font-bold text-indigo-900 truncate max-w-[118px]">
                              {row.lastLog.secShort} · {row.lastLog.itemLabel}
                            </div>
                            <div className="text-[9px] font-bold text-teal-800 truncate max-w-[118px]">
                              of {row.lastLog.presenter.name}
                            </div>
                          </div>
                        ) : (
                          <div className="text-center text-[10px] font-bold text-slate-300">—</div>
                        )}
                      </td>

                      {visibleSections.map((sec) => {
                        const cnt = row.secUnique[sec.id] || 0;
                        const tot = sec.items.length;
                        const p = tot > 0 ? Math.round((cnt / tot) * 100) : 0;
                        return (
                          <td
                            key={`lsc-${row.member.id}-${sec.id}`}
                            className="px-1 py-1.5 border-l border-purple-100 text-center align-middle"
                          >
                            <span
                              className={`inline-block w-full min-w-[46px] px-1 py-1 rounded-lg border text-[10px] font-black tabular-nums ${
                                p === 100
                                  ? 'bg-emerald-500 border-emerald-600 text-white'
                                  : cnt > 0
                                  ? 'bg-amber-100 border-amber-400 text-indigo-950'
                                  : 'bg-slate-50 border-slate-200 text-slate-300'
                              }`}
                            >
                              {cnt}/{tot}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>

              <tfoot>
                <tr className="bg-indigo-950 text-amber-200 font-black text-[10px]">
                  <td
                    style={{ left: 0 }}
                    className="sticky z-20 px-2.5 py-2 bg-indigo-950 border-t-2 border-amber-400 border-r border-amber-400/50"
                  >
                    TOTAL / AVG ({summary.count} listeners)
                  </td>
                  <td
                    style={{ left: '215px' }}
                    className="sticky z-20 px-2 py-2 bg-purple-950 text-center border-t-2 border-amber-400 border-r-2 border-r-amber-400 tabular-nums sticky-col-shadow"
                  >
                    Avg {summary.avgPct}%
                  </td>
                  <td className="px-2 py-2 text-center border-t-2 border-amber-400 border-l border-purple-700/60 tabular-nums">
                    {summary.totalListens}
                  </td>
                  <td className="px-2 py-2 text-center border-t-2 border-amber-400 border-l border-purple-700/60 tabular-nums">
                    {summary.active} active
                  </td>
                  {visibleSections.map((sec) => (
                    <td
                      key={`lfts-${sec.id}`}
                      className="px-1 py-2 text-center border-t-2 border-amber-400 border-l border-purple-700/60 tabular-nums"
                    >
                      {summary.secSums[sec.id] || 0}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </StickyTableScroll>
        )}
      </div>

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

      {/* Listener History Modal */}
      {detailRow &&
        createPortal(
          <div
            className="fixed inset-0 z-[10160] bg-indigo-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDetailRow(null);
            }}
          >
            <div className="w-full max-w-2xl max-h-[88vh] rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden flex flex-col animate-pop">
              <div className={`px-4 py-3 bg-gradient-to-r ${gradClass} border-b-2 border-amber-400 flex items-center justify-between gap-2 shrink-0`}>
                <div className="flex items-center gap-2.5 min-w-0">
                  <MemberAvatar name={detailRow.member.name} photo={detailRow.member.photo} size="sm" />
                  <div className="min-w-0">
                    <h3 style={{ color: '#FFFFFF' }} className="text-sm font-black truncate">
                      {detailRow.member.name} · Listener History
                    </h3>
                    <p className="text-[10px] font-bold text-amber-200 tabular-nums">
                      {detailRow.uniqueSubjects}/{detailRow.totalSubjects} subjects ({detailRow.pct}%) · {detailRow.totalListens} total listens (M1:{detailRow.m1Count} · M2:{detailRow.m2Count} · M3:{detailRow.m3Count})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailRow(null)}
                  className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto care-scroll divide-y divide-purple-100">
                {detailRow.logs.length === 0 ? (
                  <p className="py-12 text-center text-xs font-bold text-slate-400">
                    This member has not listened to any {title} subject yet.
                  </p>
                ) : (
                  detailRow.logs.map((l) => {
                    const slotMeta = LISTENER_SLOTS.find((s) => s.key === l.slotKey);
                    return (
                      <div key={l.id} className="px-4 py-2.5 flex items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {l.checkedAt > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 text-[9px] font-black tabular-nums">
                                {formatStamp(l.checkedAt)}
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 border border-indigo-300 text-indigo-900 text-[9px] font-black">
                              {l.secShort}
                            </span>
                            <span className={`px-1.5 py-0.5 rounded border text-[9px] font-black ${slotMeta?.cls || ''}`}>
                              {l.slotShort}
                            </span>
                          </div>
                          <p className="text-xs font-black text-indigo-950">{l.itemLabel}</p>
                          <p className="text-[11px] font-bold text-teal-800">
                            Presenter:{' '}
                            <button
                              type="button"
                              onClick={() => emitOpenMemberProfile(l.presenter)}
                              className="hover:underline font-black cursor-pointer"
                            >
                              {l.presenter.name}
                            </button>
                          </p>
                        </div>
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
