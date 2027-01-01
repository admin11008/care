import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useCare } from '../context/CareContext';
import { resolveActorName, saveAcademySlot } from '../services/careService';
import type {
  AcademySlotData,
  AcademySlotKey,
  AcademySubjectSlots,
  CategorySubView,
  CategorySubViewRequest,
  CategoryTargetKey,
  HierarchyState,
  Member,
} from '../types/care';
import {
  CategoryFocusPanel,
  CategoryModeBar,
  CategoryTargetPanel,
  useCategoryTargets,
  type CategoryFocusMemberRow,
} from './CategoryFocusTarget';
import { getMemberHierarchyFields, memberMatchesSearch } from '../utils/scope';
import { emitOpenMemberProfile } from '../utils/careEvents';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import { MemberAvatar } from './MemberAvatar';
import { CompactSearch } from './CompactSearch';
import {
  EMPTY_MINI_FILTER,
  HierarchyFilterBar,
  type MiniHierarchyFilter,
} from './HierarchyFilterBar';
import { MemberSearchPicker } from './MemberSearchPicker';
import { PaginationBar, usePagination } from './PaginationBar';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { AutoScrollStrip } from './AutoScrollStrip';
import { CuteSelect } from './CuteSelect';
import { StickyTableScroll } from './StickyTableScroll';
import { getAgeOrderIndex, stripPrefixNum } from '../utils/ordering';
import {
  ELOHIM_SECTIONS,
  PREACHING_ACADEMY_SECTIONS,
  type AcademySectionDef,
} from '../utils/academies';
import {
  ArrowUpDown,
  Award,
  BookOpen,
  Check,
  ChevronDown,
  Clock,
  Filter,
  GraduationCap,
  LayoutGrid,
  ListChecks,
  Lock,
  Search,
  Table2,
  X,
  User,
} from 'lucide-react';

interface AcademyViewProps {
  mode: 'elohim' | 'preachingAcademy';
  scope: ScopeSelection;
  requestedSubView?: CategorySubViewRequest | null;
}

type AcademySection = AcademySectionDef;

const SLOTS: { key: AcademySlotKey; label: string; short: string; accent: string; checkBg: string }[] = [
  { key: 'm1', label: 'Member 1', short: 'M1', accent: 'border-pink-200 bg-pink-50/40', checkBg: 'bg-pink-500 border-pink-500' },
  { key: 'm2', label: 'Member 2', short: 'M2', accent: 'border-violet-200 bg-violet-50/40', checkBg: 'bg-violet-500 border-violet-500' },
  { key: 'm3', label: 'Member 3', short: 'M3', accent: 'border-sky-200 bg-sky-50/40', checkBg: 'bg-sky-500 border-sky-500' },
  { key: 'sj', label: 'Saengdonim / Jibsanim', short: 'S/J', accent: 'border-amber-200 bg-amber-50/40', checkBg: 'bg-amber-500 border-amber-500' },
  { key: 'ov', label: 'Overseer', short: 'OV', accent: 'border-emerald-200 bg-emerald-50/40', checkBg: 'bg-emerald-500 border-emerald-500' },
];

function formatStamp(ts?: number | null): string {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function computeProgress(
  data: Record<string, AcademySubjectSlots> | undefined,
  sections: AcademySection[]
) {
  let totalItems = 0;
  let completedItems = 0;
  let totalChecks = 0;
  let totalSlots = 0;

  const perSection = sections.map((sec) => {
    let secChecks = 0;
    let secCompleted = 0;
    const secSlots = sec.items.length * SLOTS.length;
    sec.items.forEach((item) => {
      const slots = data?.[item.key];
      let itemChecks = 0;
      SLOTS.forEach((s) => {
        if (slots?.[s.key]?.checked) itemChecks += 1;
      });
      secChecks += itemChecks;
      if (itemChecks === SLOTS.length) secCompleted += 1;
    });
    totalItems += sec.items.length;
    completedItems += secCompleted;
    totalChecks += secChecks;
    totalSlots += secSlots;
    return {
      id: sec.id,
      checks: secChecks,
      slots: secSlots,
      completed: secCompleted,
      total: sec.items.length,
      pct: secSlots ? Math.round((secChecks / secSlots) * 100) : 0,
    };
  });

  return {
    totalItems,
    completedItems,
    totalChecks,
    totalSlots,
    pct: totalSlots ? Math.round((totalChecks / totalSlots) * 100) : 0,
    perSection,
  };
}

export const AcademyView: React.FC<AcademyViewProps> = ({ mode, scope, requestedSubView }) => {
  const { careUser, monthKey, scopedHierarchy, fullHierarchy, academiesByMember } = useCare();
  const sections = mode === 'elohim' ? ELOHIM_SECTIONS : PREACHING_ACADEMY_SECTIONS;
  const targetCategory: CategoryTargetKey = mode === 'elohim' ? 'elohim' : 'preaching_academy';
  const [subView, setSubView] = useState<CategorySubView>(requestedSubView?.view || 'input');
  const [focusBucket, setFocusBucket] = useState<string>(requestedSubView?.focusBucket || 'p25');
  const targetsByMember = useCategoryTargets(targetCategory, monthKey, careUser);

  useEffect(() => {
    if (!requestedSubView) return;
    setSubView(requestedSubView.view);
    if (requestedSubView.focusBucket) setFocusBucket(requestedSubView.focusBucket);
  }, [requestedSubView?.ts, requestedSubView?.view, requestedSubView?.focusBucket]);

  const [view, setViewState] = useState<'input' | 'summary'>(() => {
    try {
      const saved = localStorage.getItem(`care_academy_view_v2_${mode}`);
      if (saved === 'input' || saved === 'summary') return saved;
    } catch {}
    return 'summary';
  });
  const [matrixMode, setMatrixMode] = useState<'sections' | 'subjects'>('sections');
  const [tableSectionFilter, setTableSectionFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'any' | 'zero' | 'p1_24' | 'p25_49' | 'p50_74' | 'p75_99' | 'p100'
  >('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'format' | 'asc' | 'desc' | 'pct_desc' | 'pct_asc'>('format');
  const [filterAge, setFilterAge] = useState('');
  const [filterGroup, setFilterGroup] = useState('');
  const [filterUnit, setFilterUnit] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);
  const [selectedMemberId, setSelectedMemberIdState] = useState<string>(() => {
    try {
      return localStorage.getItem(`care_academy_member_${mode}`) || '';
    } catch {
      return '';
    }
  });
  const [activeSectionId, setActiveSectionIdState] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(`care_academy_sec_${mode}`);
      if (saved && sections.some((s) => s.id === saved)) return saved;
    } catch {}
    return sections[0].id;
  });

  const setView = (next: 'input' | 'summary') => {
    setViewState(next);
    try {
      localStorage.setItem(`care_academy_view_v2_${mode}`, next);
    } catch {}
  };
  const setSelectedMemberId = (id: string) => {
    setSelectedMemberIdState(id);
    try {
      localStorage.setItem(`care_academy_member_${mode}`, id);
    } catch {}
  };
  const setActiveSectionId = (id: string) => {
    setActiveSectionIdState(id);
    try {
      localStorage.setItem(`care_academy_sec_${mode}`, id);
    } catch {}
  };

  // Restore saved section when switching between Elohim Academy and Preaching Academy
  useEffect(() => {
    setTableSectionFilter('');
    setStatusFilter('all');
    try {
      const savedView = localStorage.getItem(`care_academy_view_v2_${mode}`);
      setViewState(savedView === 'input' || savedView === 'summary' ? savedView : 'summary');
    } catch {
      setViewState('summary');
    }
    try {
      const saved = localStorage.getItem(`care_academy_sec_${mode}`);
      if (saved && sections.some((s) => s.id === saved)) {
        setActiveSectionIdState(saved);
        return;
      }
    } catch {}
    setActiveSectionIdState(sections[0].id);
  }, [mode, sections]);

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

  const memberRows = useMemo(() => {
    let list = scopedMembers.map((member) => {
      const rec = academiesByMember[member.id];
      const map = mode === 'elohim' ? rec?.elohim : rec?.preachingAcademy;
      const prog = computeProgress(map, sections);
      return { member, map, prog, updatedAt: rec?.updatedAt, updatedByName: rec?.updatedByName };
    });

    if (search.trim()) {
      list = list.filter((x) => memberMatchesSearch(x.member, search, fullHierarchy));
    }
    if (filterAge || filterGroup || filterUnit) {
      list = list.filter((x) => {
        const f = getMemberHierarchyFields(x.member, fullHierarchy);
        if (filterAge && f.age !== filterAge) return false;
        if (filterGroup && stripPrefixNum(f.group) !== filterGroup) return false;
        if (filterUnit && stripPrefixNum(f.unit) !== filterUnit) return false;
        return true;
      });
    }
    if (statusFilter !== 'all') {
      list = list.filter((x) => {
        const p = x.prog.pct;
        if (statusFilter === 'any') return x.prog.totalChecks > 0;
        if (statusFilter === 'zero') return x.prog.totalChecks === 0;
        if (statusFilter === 'p1_24') return x.prog.totalChecks > 0 && p <= 24;
        if (statusFilter === 'p25_49') return p >= 25 && p <= 49;
        if (statusFilter === 'p50_74') return p >= 50 && p <= 74;
        if (statusFilter === 'p75_99') return p >= 75 && p <= 99;
        if (statusFilter === 'p100') return p === 100;
        return true;
      });
    }
    if (sortBy === 'asc') return [...list].sort((a, b) => a.member.name.localeCompare(b.member.name));
    if (sortBy === 'desc') return [...list].sort((a, b) => b.member.name.localeCompare(a.member.name));
    if (sortBy === 'pct_desc') return [...list].sort((a, b) => b.prog.pct - a.prog.pct || b.prog.totalChecks - a.prog.totalChecks);
    if (sortBy === 'pct_asc') return [...list].sort((a, b) => a.prog.pct - b.prog.pct || a.prog.totalChecks - b.prog.totalChecks);
    return list;
  }, [scopedMembers, academiesByMember, mode, sections, search, filterAge, filterGroup, filterUnit, statusFilter, sortBy, fullHierarchy]);

  const acadResetKey = `${mode}|${scope.projectId}|${scope.areaId}|${scope.ageId}|${scope.groupId}|${scope.unitId}|${search}|${filterAge}|${filterGroup}|${filterUnit}|${statusFilter}|${sortBy}|${tableSectionFilter}`;
  const pagination = usePagination(memberRows, 50, acadResetKey);

  const visibleTableSections = useMemo(
    () => (tableSectionFilter ? sections.filter((s) => s.id === tableSectionFilter) : sections),
    [sections, tableSectionFilter]
  );

  const visibleTableSubjects = useMemo(
    () =>
      visibleTableSections.flatMap((sec) =>
        sec.items.map((item) => ({ sec, item }))
      ),
    [visibleTableSections]
  );

  const tableSummary = useMemo(() => {
    const memberCount = memberRows.length;
    let membersStarted = 0;
    let totalCompleted = 0;
    let totalChecks = 0;
    let pctSum = 0;
    const secCompleted: Record<string, number> = {};
    const subjCompleted: Record<string, number> = {};

    memberRows.forEach(({ map, prog }) => {
      if (prog.totalChecks > 0) membersStarted += 1;
      totalCompleted += prog.completedItems;
      totalChecks += prog.totalChecks;
      pctSum += prog.pct;
      prog.perSection.forEach((sp) => {
        secCompleted[sp.id] = (secCompleted[sp.id] || 0) + sp.completed;
      });
      if (map) {
        Object.entries(map).forEach(([itemKey, slots]) => {
          if (!slots) return;
          const cnt = SLOTS.filter((s) => slots[s.key]?.checked).length;
          if (cnt === SLOTS.length) {
            subjCompleted[itemKey] = (subjCompleted[itemKey] || 0) + 1;
          }
        });
      }
    });

    return {
      memberCount,
      membersStarted,
      avgPct: memberCount > 0 ? Math.round(pctSum / memberCount) : 0,
      totalCompleted,
      totalChecks,
      secCompleted,
      subjCompleted,
    };
  }, [memberRows]);

  const allSelected = memberRows.length > 0 && memberRows.every((r) => selectedIds.has(r.member.id));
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
    else setSelectedIds(new Set(memberRows.map((r) => r.member.id)));
  };

  useEffect(() => {
    if (!selectedMemberId && memberRows.length > 0) {
      setSelectedMemberId(memberRows[0].member.id);
    } else if (selectedMemberId && !memberRows.some((r) => r.member.id === selectedMemberId)) {
      setSelectedMemberId(memberRows[0]?.member.id || '');
    }
  }, [memberRows, selectedMemberId]);

  const selectedRow =
    memberRows.find((r) => r.member.id === selectedMemberId) || memberRows[0] || null;
  const activeSection =
    sections.find((s) => s.id === activeSectionId) || sections[0];

  const overallStats = useMemo(() => {
    const count = memberRows.length;
    if (count === 0) return { avgPct: 0, totalCompleted: 0, totalChecks: 0 };
    let sumPct = 0;
    let totalCompleted = 0;
    let totalChecks = 0;
    memberRows.forEach((r) => {
      sumPct += r.prog.pct;
      totalCompleted += r.prog.completedItems;
      totalChecks += r.prog.totalChecks;
    });
    return {
      avgPct: Math.round(sumPct / count),
      totalCompleted,
      totalChecks,
    };
  }, [memberRows]);

  const isElohim = mode === 'elohim';
  const isAdmin = careUser?.role === 'admin';
  const canEditSJ = Boolean(isAdmin || careUser?.canSignSJ);
  const title = isElohim ? 'Elohim Academy' : 'Preaching Academy';
  const subtitle = isElohim
    ? 'Levels 1–5 · Staff of Moses 1 & 2'
    : 'Books 1–8 · 80 Subjects';
  const gradClass = isElohim
    ? 'from-indigo-950 via-purple-900 to-amber-800'
    : 'from-emerald-950 via-teal-900 to-indigo-950';

  const focusRows = useMemo<CategoryFocusMemberRow[]>(
    () =>
      scopedMembers.map((member) => {
        const rec = academiesByMember[member.id];
        const map = mode === 'elohim' ? rec?.elohim : rec?.preachingAcademy;
        const prog = computeProgress(map, sections);
        return {
          member,
          value: prog.pct,
          displayBadge: `${prog.pct}%`,
        };
      }),
    [scopedMembers, academiesByMember, mode, sections]
  );

  const scopedTargetCount = useMemo(
    () => scopedMembers.reduce((sum, m) => sum + (targetsByMember[m.id] ? 1 : 0), 0),
    [scopedMembers, targetsByMember]
  );

  return (
    <div className="space-y-3">
      <CategoryModeBar
        category={targetCategory}
        subView={subView}
        onSubViewChange={setSubView}
        focusBucket={focusBucket}
        onFocusBucketChange={setFocusBucket}
        targetCount={scopedTargetCount}
      />
      {subView === 'focus' ? (
        <CategoryFocusPanel
          category={targetCategory}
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
          category={targetCategory}
          monthKey={monthKey}
          rows={focusRows}
          fullHierarchy={fullHierarchy}
          careUser={careUser}
          targetsByMember={targetsByMember}
        />
      ) : (
        <>
      {/* Compact Cute Header + Inline Stats */}
      <div className="care-card rounded-2xl px-3.5 py-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl bg-gradient-to-br ${gradClass} text-white flex items-center justify-center shadow-sm shrink-0`}
            >
              {isElohim ? <GraduationCap className="w-4 h-4" /> : <BookOpen className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-indigo-950 leading-tight truncate">{title}</h2>
              <p className="text-[10px] text-slate-500 font-bold truncate">{subtitle}</p>
            </div>
          </div>

          {/* Cute Compact Inline KPI Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2 py-1 rounded-lg bg-purple-50 border border-purple-200 text-[10px] font-extrabold text-indigo-950 tabular-nums">
              Members: {memberRows.length}
            </span>
            <span className="px-2 py-1 rounded-lg bg-violet-50 border border-violet-300 text-[10px] font-extrabold text-violet-800 tabular-nums">
              Progress: {overallStats.avgPct}%
            </span>
            <span className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-[10px] font-extrabold text-emerald-800 tabular-nums">
              Done: {overallStats.totalCompleted}
            </span>
            <span className="px-2 py-1 rounded-lg bg-pink-50 border border-pink-300 text-[10px] font-extrabold text-pink-800 tabular-nums">
              Stamps: {overallStats.totalChecks}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search / Life No..."
                className="w-36 sm:w-40 pl-8 pr-2.5 py-1.5 rounded-xl bg-white border border-purple-200 text-[11px] font-semibold outline-none focus:border-pink-400"
              />
            </div>

            <div className="inline-flex p-0.5 rounded-xl bg-purple-100/80 border border-purple-300">
              <button
                type="button"
                onClick={() => setView('summary')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 cursor-pointer ${
                  view === 'summary'
                    ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-200 shadow-xs'
                    : 'text-indigo-950 hover:bg-white/70'
                }`}
              >
                <Table2 className="w-3 h-3" />
                Members Table
              </button>
              <button
                type="button"
                onClick={() => setView('input')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold flex items-center gap-1 cursor-pointer ${
                  view === 'input'
                    ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-200 shadow-xs'
                    : 'text-indigo-950 hover:bg-white/70'
                }`}
              >
                <LayoutGrid className="w-3 h-3" />
                Input Cards
              </button>
            </div>
          </div>
        </div>

        {/* Sleek Thin Status Bar */}
        <div className="h-1.5 w-full rounded-full bg-purple-100 overflow-hidden">
          <div
            className={`h-full rounded-full bg-gradient-to-r ${gradClass} transition-all duration-700`}
            style={{ width: `${overallStats.avgPct}%` }}
          />
        </div>
      </div>

      {view === 'summary' ? (
        /* ROYAL ALL-MEMBERS PROGRESS TABLE (Matches Study Tracker Table!) */
        <div className="space-y-2.5">
          {/* Section Filter Chips */}
          {sections.length > 1 && (
            <div className="care-card rounded-2xl px-3 py-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTableSectionFilter('')}
                className={`px-2.5 py-1 rounded-xl border text-[10px] font-black cursor-pointer ${
                  !tableSectionFilter
                    ? 'bg-indigo-950 border-amber-400 text-amber-200'
                    : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                }`}
              >
                All Sections ({sections.length})
              </button>
              {sections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() =>
                    setTableSectionFilter(tableSectionFilter === sec.id ? '' : sec.id)
                  }
                  className={`px-2 py-1 rounded-xl border text-[10px] font-black cursor-pointer tabular-nums ${
                    tableSectionFilter === sec.id
                      ? 'bg-amber-400 border-amber-500 text-indigo-950'
                      : 'bg-purple-50 border-purple-200 text-indigo-950 hover:border-amber-400'
                  }`}
                  title={sec.label}
                >
                  {sec.shortLabel} ({sec.items.length})
                </button>
              ))}
            </div>
          )}

          {/* Control Bar */}
          <div className="care-card rounded-2xl p-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 flex-1">
              <CompactSearch
                value={search}
                onChange={setSearch}
                placeholder="Search member / Life No..."
                focusRingClass="focus:border-violet-400"
              />
              <div className="flex items-center gap-1">
                <Filter className="w-3 h-3 text-violet-600 hidden sm:block" />
                <CuteSelect
                  value={statusFilter}
                  onChange={(v) => setStatusFilter(v as typeof statusFilter)}
                  tone="violet"
                  size="xs"
                  menuTitle="Progress Filter"
                  options={[
                    { value: 'all', label: 'All Members' },
                    { value: 'any', label: 'Started (≥1 stamp)' },
                    { value: 'zero', label: 'Not Started (0)' },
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
                  menuTitle="Sort Members"
                  options={[
                    { value: 'format', label: 'Format Order' },
                    { value: 'asc', label: 'Name A → Z' },
                    { value: 'desc', label: 'Name Z → A' },
                    { value: 'pct_desc', label: 'Progress High → Low' },
                    { value: 'pct_asc', label: 'Progress Low → High' },
                  ]}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-1.5">
              <HierarchyFilterBar
                value={{ age: filterAge, group: filterGroup, unit: filterUnit }}
                onChange={(next: MiniHierarchyFilter) => {
                  setFilterAge(next.age);
                  setFilterGroup(next.group);
                  setFilterUnit(next.unit);
                }}
                options={filterOptions}
                selectedCount={selectedIds.size}
                allSelected={allSelected}
                onToggleSelectAll={toggleSelectAll}
                onClearSelection={() => setSelectedIds(new Set())}
              />
              <div className="inline-flex p-0.5 rounded-xl bg-amber-50 border border-amber-400/80">
                <button
                  type="button"
                  onClick={() => setMatrixMode('sections')}
                  className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer inline-flex items-center gap-1 ${
                    matrixMode === 'sections'
                      ? 'bg-indigo-950 text-amber-200'
                      : 'text-indigo-950 hover:bg-white'
                  }`}
                >
                  <LayoutGrid className="w-3 h-3" />
                  Sections
                </button>
                <button
                  type="button"
                  onClick={() => setMatrixMode('subjects')}
                  className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer inline-flex items-center gap-1 ${
                    matrixMode === 'subjects'
                      ? 'bg-indigo-950 text-amber-200'
                      : 'text-indigo-950 hover:bg-white'
                  }`}
                >
                  <ListChecks className="w-3 h-3" />
                  Subjects ({visibleTableSubjects.length})
                </button>
              </div>
            </div>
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

          <div className="care-card rounded-3xl overflow-hidden">
            {memberRows.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <p className="text-sm font-black text-slate-600">No members match your filter</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                    setFilterAge(EMPTY_MINI_FILTER.age);
                    setFilterGroup(EMPTY_MINI_FILTER.group);
                    setFilterUnit(EMPTY_MINI_FILTER.unit);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-amber-100 border border-amber-400 text-[11px] font-black text-indigo-950 cursor-pointer"
                >
                  Reset Filters
                </button>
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
                          # · Member ({memberRows.length})
                        </span>
                      </th>
                      <th
                        rowSpan={2}
                        style={{ width: '132px', minWidth: '132px', maxWidth: '132px', left: '215px' }}
                        className="sticky z-40 px-2 py-2 text-center font-black border-b-2 border-r-2 border-r-amber-400 border-b-amber-400/70 bg-purple-950 sticky-col-shadow"
                      >
                        <div className="text-[10px] text-amber-200 leading-tight">Progress</div>
                        <div className="text-[9px] text-amber-100/80 font-bold">
                          Done / Stamps
                        </div>
                      </th>
                      <th
                        rowSpan={2}
                        className="px-2 py-2 text-center font-black border-b-2 border-l border-white/20 bg-indigo-950 min-w-[110px]"
                      >
                        <span className="text-[10px] text-amber-200">Last Updated</span>
                      </th>
                      {matrixMode === 'sections' ? (
                        <th
                          colSpan={visibleTableSections.length}
                          className="px-2 py-1 text-center font-black text-[10px] text-amber-200 border-b border-l border-amber-400/50 bg-indigo-900"
                        >
                          {title} Sections ({visibleTableSections.length}) · Click any cell to sign
                          5 slots
                        </th>
                      ) : (
                        visibleTableSections.map((sec) => (
                          <th
                            key={`asg-${sec.id}`}
                            colSpan={sec.items.length}
                            className={`px-2 py-1 text-center font-black text-[10px] border-b border-l border-amber-400/50 whitespace-nowrap ${
                              isElohim ? 'bg-indigo-900 text-amber-200' : 'bg-teal-900 text-teal-100'
                            }`}
                          >
                            {sec.label} ({sec.items.length})
                          </th>
                        ))
                      )}
                    </tr>
                    <tr className="bg-purple-50 text-indigo-950">
                      {matrixMode === 'sections'
                        ? visibleTableSections.map((sec) => (
                            <th
                              key={`ash-${sec.id}`}
                              className={`px-1.5 py-1.5 text-center font-extrabold text-[10px] border-b-2 border-l border-purple-200 whitespace-nowrap min-w-[60px] ${
                                isElohim ? 'bg-indigo-50 text-indigo-950' : 'bg-teal-50 text-teal-950'
                              }`}
                              title={`${sec.label} (${sec.items.length} subjects)`}
                            >
                              <div>{sec.shortLabel}</div>
                              <div className="text-[9px] opacity-70 tabular-nums">
                                /{sec.items.length}
                              </div>
                            </th>
                          ))
                        : visibleTableSubjects.map(({ sec, item }) => {
                            const shortCode = item.label.match(/^(\d+-\d+)/)?.[1] || sec.shortLabel;
                            return (
                              <th
                                key={`asubh-${item.key}`}
                                className={`px-1 py-1.5 text-center font-extrabold text-[9px] border-b-2 border-l border-purple-200 min-w-[44px] max-w-[54px] ${
                                  isElohim
                                    ? 'bg-indigo-50/80 text-indigo-950'
                                    : 'bg-teal-50/80 text-teal-950'
                                }`}
                                title={`${sec.label}\n${item.label}`}
                              >
                                <div className="truncate">{shortCode}</div>
                              </th>
                            );
                          })}
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-purple-100 bg-white">
                    {pagination.pageItems.map((row, idx) => {
                      const rowNum = pagination.startIdx + idx + 1;
                      const isCheckedRow = selectedIds.has(row.member.id);
                      const { member, map, prog } = row;
                      return (
                        <tr
                          key={member.id}
                          className={`group transition-colors ${
                            isCheckedRow ? 'bg-amber-50/70' : 'hover:bg-purple-50/40'
                          }`}
                        >
                          {/* Sticky Col 1: # · Member */}
                          <td
                            style={{ width: '215px', minWidth: '215px', maxWidth: '215px', left: 0 }}
                            className={`sticky z-20 px-2.5 py-2 border-r border-purple-200 align-middle ${
                              isCheckedRow ? 'bg-amber-50' : 'bg-white group-hover:bg-purple-50'
                            }`}
                          >
                            <div className="flex items-start gap-1.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isCheckedRow}
                                onChange={() => toggleSelect(member.id)}
                                className="w-3.5 h-3.5 mt-1 accent-amber-500 cursor-pointer shrink-0"
                              />
                              <span className="text-[10px] font-black text-slate-400 mt-1 tabular-nums w-5 shrink-0">
                                {rowNum}
                              </span>
                              <MemberAvatar name={member.name} photo={member.photo} size="xs" />
                              <div className="min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => emitOpenMemberProfile(member)}
                                  className="text-[11px] font-black text-indigo-950 hover:text-violet-700 hover:underline truncate block max-w-full text-left cursor-pointer leading-tight"
                                >
                                  {member.name}
                                </button>
                                <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                  <span className="px-1 rounded bg-purple-100 text-purple-900 text-[9px] font-bold tabular-nums">
                                    {prog.totalChecks}/{prog.totalSlots} stamps
                                  </span>
                                </div>
                                <MemberHierarchyBadges member={member} hierarchy={fullHierarchy} compact />
                              </div>
                            </div>
                          </td>

                          {/* Sticky Col 2: Progress + % */}
                          <td
                            style={{ width: '132px', minWidth: '132px', maxWidth: '132px', left: '215px' }}
                            className={`sticky z-20 px-2 py-2 border-r-2 border-r-amber-400 sticky-col-shadow align-middle ${
                              isCheckedRow ? 'bg-amber-50' : 'bg-white group-hover:bg-purple-50'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedMemberId(member.id);
                                setView('input');
                              }}
                              className="w-full text-left space-y-1 cursor-pointer hover:opacity-85"
                              title="Open Input Cards for this member"
                            >
                              <div className="flex items-center justify-between text-[10px] font-black tabular-nums">
                                <span className="text-indigo-950">
                                  {prog.completedItems}/{prog.totalItems}
                                </span>
                                <span
                                  className={
                                    prog.pct === 100
                                      ? 'text-emerald-700'
                                      : prog.pct >= 50
                                      ? 'text-violet-700'
                                      : prog.pct > 0
                                      ? 'text-amber-700'
                                      : 'text-slate-400'
                                  }
                                >
                                  {prog.pct}%
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-purple-100 overflow-hidden border border-purple-200">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    prog.pct === 100
                                      ? 'bg-emerald-500'
                                      : `bg-gradient-to-r ${gradClass}`
                                  }`}
                                  style={{ width: `${prog.pct}%` }}
                                />
                              </div>
                            </button>
                          </td>

                          {/* Col 3: Last Updated */}
                          <td className="px-2 py-1.5 border-l border-purple-100 text-center align-middle">
                            {row.updatedAt && prog.totalChecks > 0 ? (
                              <div className="text-left">
                                <div className="text-[9px] font-black text-amber-950 tabular-nums">
                                  {formatStamp(row.updatedAt)}
                                </div>
                                {row.updatedByName && (
                                  <div className="text-[9px] font-bold text-teal-800 truncate max-w-[104px]">
                                    by {row.updatedByName}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[10px] font-bold text-slate-300">—</span>
                            )}
                          </td>

                          {/* Matrix Cells: Sections OR Individual Subjects */}
                          {matrixMode === 'sections'
                            ? visibleTableSections.map((sec) => {
                                const sp = prog.perSection.find((x) => x.id === sec.id);
                                const completed = sp?.completed || 0;
                                const total = sp?.total || sec.items.length;
                                const pct = sp?.pct || 0;
                                const checks = sp?.checks || 0;
                                return (
                                  <td
                                    key={`asc-${member.id}-${sec.id}`}
                                    className="px-1 py-1.5 border-l border-purple-100 text-center align-middle"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedMemberId(member.id);
                                        setActiveSectionId(sec.id);
                                        setView('input');
                                      }}
                                      className={`w-full min-w-[48px] px-1 py-1 rounded-lg border text-[10px] font-black tabular-nums cursor-pointer transition-all hover:scale-[1.03] ${
                                        pct === 100
                                          ? 'bg-emerald-500 border-emerald-600 text-white shadow-xs'
                                          : checks > 0
                                          ? 'bg-amber-100 border-amber-400 text-indigo-950'
                                          : 'bg-slate-50 border-slate-200 text-slate-300 hover:border-amber-400 hover:text-indigo-900'
                                      }`}
                                      title={`${member.name} · ${sec.label}\nCompleted: ${completed}/${total} (${pct}%)\nStamps: ${checks}/${sp?.slots || total * 5}\nClick to open & sign`}
                                    >
                                      <div>{completed}/{total}</div>
                                      {checks > 0 && pct < 100 && (
                                        <div className="text-[8px] opacity-75">{pct}%</div>
                                      )}
                                    </button>
                                  </td>
                                );
                              })
                            : visibleTableSubjects.map(({ sec, item }) => {
                                const slots = map?.[item.key];
                                const cnt = SLOTS.filter((s) => slots?.[s.key]?.checked).length;
                                const allDone = cnt === SLOTS.length;
                                return (
                                  <td
                                    key={`asubc-${member.id}-${item.key}`}
                                    className="px-0.5 py-1 border-l border-purple-100 text-center align-middle"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSelectedMemberId(member.id);
                                        setActiveSectionId(sec.id);
                                        setView('input');
                                      }}
                                      className={`w-8 h-7 mx-auto rounded-lg border inline-flex items-center justify-center text-[9px] font-black tabular-nums cursor-pointer transition-all hover:scale-105 ${
                                        allDone
                                          ? 'bg-emerald-500 border-emerald-600 text-white'
                                          : cnt > 0
                                          ? 'bg-amber-100 border-amber-400 text-indigo-950'
                                          : 'bg-white border-purple-200 text-slate-300 hover:border-amber-500 hover:bg-amber-50'
                                      }`}
                                      title={`${member.name} · ${item.label}\nSigned slots: ${cnt}/${SLOTS.length}\nClick to open & sign`}
                                    >
                                      {allDone ? (
                                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                                      ) : cnt > 0 ? (
                                        `${cnt}/5`
                                      ) : (
                                        '·'
                                      )}
                                    </button>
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
                        TOTAL / AVG ({tableSummary.memberCount} members)
                      </td>
                      <td
                        style={{ left: '215px' }}
                        className="sticky z-20 px-2 py-2 bg-purple-950 text-center border-t-2 border-amber-400 border-r-2 border-r-amber-400 tabular-nums sticky-col-shadow"
                      >
                        Avg {tableSummary.avgPct}%
                      </td>
                      <td className="px-2 py-2 text-center border-t-2 border-amber-400 border-l border-purple-700/60 tabular-nums">
                        {tableSummary.membersStarted} started
                      </td>
                      {matrixMode === 'sections'
                        ? visibleTableSections.map((sec) => (
                            <td
                              key={`afts-${sec.id}`}
                              className="px-1 py-2 text-center border-t-2 border-amber-400 border-l border-purple-700/60 tabular-nums"
                            >
                              {tableSummary.secCompleted[sec.id] || 0}
                            </td>
                          ))
                        : visibleTableSubjects.map(({ item }) => (
                            <td
                              key={`aftsub-${item.key}`}
                              className="px-1 py-2 text-center border-t-2 border-amber-400 border-l border-purple-700/60 tabular-nums"
                            >
                              {tableSummary.subjCompleted[item.key] || 0}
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
        </div>
      ) : memberRows.length === 0 ? (
        <div className="care-card rounded-3xl p-10 text-center text-xs font-bold text-slate-400">
          No members found in current scope.
        </div>
      ) : (
        /* INPUT / DETAIL VIEW: Smart Mobile Popup Picker + PC Sidebar + Compact Subject Cards */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Mobile Compact Member Picker Button (Opens smart bottom-sheet popup!) */}
          <div className="lg:hidden">
            <button
              type="button"
              onClick={() => setMobilePickerOpen(true)}
              className={`w-full px-3.5 py-2.5 rounded-2xl bg-gradient-to-r ${gradClass} text-white border border-amber-300 shadow-md flex items-center justify-between gap-2 cursor-pointer`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <User className="w-4 h-4 text-amber-200 shrink-0" />
                <span className="text-xs font-extrabold truncate">
                  {selectedRow ? selectedRow.member.name : 'Select Member'}
                </span>
                {selectedRow && (
                  <span className="px-1.5 py-0.5 rounded-full bg-black/25 border border-white/40 text-[10px] font-extrabold shrink-0">
                    {selectedRow.prog.pct}%
                  </span>
                )}
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/20 text-[10px] font-extrabold shrink-0">
                {memberRows.length} Members
                <ChevronDown className="w-3.5 h-3.5" />
              </span>
            </button>
          </div>

          {/* Mobile Member Picker Bottom-Sheet Popup */}
          {mobilePickerOpen &&
            createPortal(
              <div
                className="fixed inset-0 z-[9950] bg-indigo-950/60 flex items-end justify-center lg:hidden"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setMobilePickerOpen(false);
                }}
              >
                <div className="w-full max-h-[82dvh] rounded-t-3xl bg-[#faf6ee] border-t-2 border-amber-400 shadow-2xl flex flex-col overflow-hidden animate-pop">
                  <div className={`px-4 py-3 bg-gradient-to-r ${gradClass} border-b border-amber-300/60 flex items-center justify-between shrink-0`}>
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-white flex items-center gap-1.5">
                        <User className="w-4 h-4 text-amber-200" />
                        Select Member ({memberRows.length})
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobilePickerOpen(false)}
                      className="p-1.5 rounded-xl bg-white/20 text-white cursor-pointer"
                      aria-label="Close"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="p-3 space-y-2 border-b border-amber-200 bg-white shrink-0">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search name / Life No..."
                        className="w-full pl-8 pr-2 py-1.5 rounded-xl bg-purple-50/40 border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
                      />
                    </div>
                    <div className={`grid gap-1.5 ${filterOptions.ages.length > 1 ? 'grid-cols-2' : 'grid-cols-3'}`}>
                      {filterOptions.ages.length > 1 && (
                        <CuteSelect
                          value={filterAge}
                          onChange={setFilterAge}
                          tone="sky"
                          size="xs"
                          menuTitle="Filter Age"
                          className="w-full"
                          options={[
                            { value: '', label: 'Age' },
                            ...filterOptions.ages.map((a) => ({ value: a, label: a })),
                          ]}
                        />
                      )}
                      <CuteSelect
                        value={filterGroup}
                        onChange={setFilterGroup}
                        tone="amber"
                        size="xs"
                        menuTitle="Filter Group"
                        className="w-full"
                        options={[
                          { value: '', label: 'Grp' },
                          ...filterOptions.groups.map((g) => ({ value: g, label: `G: ${g}`, sublabel: `Group ${g}` })),
                        ]}
                      />
                      <CuteSelect
                        value={filterUnit}
                        onChange={setFilterUnit}
                        tone="emerald"
                        size="xs"
                        menuTitle="Filter Unit"
                        className="w-full"
                        options={[
                          { value: '', label: 'Unit' },
                          ...filterOptions.units.map((u) => ({ value: u, label: `U: ${u}`, sublabel: `Unit ${u}` })),
                        ]}
                      />
                      <CuteSelect
                        value={sortBy}
                        onChange={(v) => setSortBy(v as typeof sortBy)}
                        tone="violet"
                        size="xs"
                        menuTitle="Sort Members"
                        className="w-full"
                        options={[
                          { value: 'format', label: 'Fmt', sublabel: 'Format Order' },
                          { value: 'asc', label: 'A→Z', sublabel: 'Name Ascending' },
                          { value: 'desc', label: 'Z→A', sublabel: 'Name Descending' },
                          { value: 'pct_desc', label: '% ↓', sublabel: 'Highest Progress' },
                          { value: 'pct_asc', label: '% ↑', sublabel: 'Lowest Progress' },
                        ]}
                      />
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto care-scroll p-2.5 space-y-1.5">
                    {pagination.pageItems.map(({ member, prog }, rowIdx) => {
                      const active = selectedRow?.member.id === member.id;
                      return (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() => {
                            setSelectedMemberId(member.id);
                            setMobilePickerOpen(false);
                          }}
                          className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-2xl border text-left cursor-pointer transition-all ${
                            active
                              ? `bg-gradient-to-r ${gradClass} text-white border-transparent shadow-sm`
                              : 'bg-white border-purple-100 text-slate-700'
                          }`}
                        >
                          <span
                            className={`min-w-[22px] h-5 px-1 rounded-md text-[10px] font-extrabold tabular-nums flex items-center justify-center shrink-0 border ${
                              active
                                ? 'bg-black/25 border-white/40 text-white'
                                : 'bg-purple-50 border-purple-200 text-indigo-900'
                            }`}
                          >
                            {pagination.startIdx + rowIdx + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-xs font-extrabold truncate">{member.name}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                                  active
                                    ? 'bg-black/25 border border-white/50 text-white'
                                    : 'bg-purple-100 border border-purple-300 text-violet-800'
                                }`}
                              >
                                {prog.pct}%
                              </span>
                            </div>
                            <div className="mt-1 h-1 w-full rounded-full bg-black/15 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${active ? 'bg-amber-300' : 'bg-pink-500'}`}
                                style={{ width: `${prog.pct}%` }}
                              />
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {pagination.totalPages > 1 && (
                    <div className="px-3 py-2 bg-white border-t border-amber-200 flex items-center justify-between text-[11px] font-extrabold shrink-0">
                      <button
                        type="button"
                        disabled={pagination.page <= 1}
                        onClick={() => pagination.setPage(pagination.page - 1)}
                        className="px-3 py-1 rounded-lg bg-white border border-amber-300 text-indigo-950 disabled:opacity-35 cursor-pointer"
                      >
                        Prev
                      </button>
                      <span className="text-slate-600 tabular-nums">
                        {pagination.startIdx + 1}–{pagination.endIdx} / {pagination.totalItems}
                      </span>
                      <button
                        type="button"
                        disabled={pagination.page >= pagination.totalPages}
                        onClick={() => pagination.setPage(pagination.page + 1)}
                        className="px-3 py-1 rounded-lg bg-white border border-amber-300 text-indigo-950 disabled:opacity-35 cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  )}
                </div>
              </div>,
              document.body
            )}

          {/* Desktop Member Picker Sidebar (Hidden on mobile!) */}
          <div className="hidden lg:block lg:col-span-3 lg:sticky lg:top-2 lg:self-start z-20 care-card rounded-3xl p-2.5 space-y-2 shadow-md">
            <div className="flex items-center justify-between gap-1 px-0.5">
              <p className="text-[11px] font-extrabold text-slate-600 uppercase flex items-center gap-1">
                <User className="w-3.5 h-3.5 text-pink-500" />
                Members ({memberRows.length})
              </p>
              <button
                type="button"
                onClick={toggleSelectAll}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold border cursor-pointer transition-all ${
                  allSelected
                    ? 'bg-amber-400 border-amber-500 text-indigo-950'
                    : 'bg-purple-50 border-purple-200 text-indigo-950 hover:border-amber-400'
                }`}
              >
                {selectedIds.size > 0 ? `Sel (${selectedIds.size})` : 'All'}
              </button>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name / Life No..."
                className="w-full pl-8 pr-2 py-1.5 rounded-xl bg-white border border-purple-200 text-[11px] font-bold outline-none focus:border-amber-500"
              />
            </div>
            <div className={`grid gap-1 ${filterOptions.ages.length > 1 ? 'grid-cols-2' : 'grid-cols-3'}`}>
              {filterOptions.ages.length > 1 && (
                <CuteSelect
                  value={filterAge}
                  onChange={setFilterAge}
                  tone="sky"
                  size="xs"
                  menuTitle="Filter Age"
                  className="w-full"
                  options={[
                    { value: '', label: 'Age' },
                    ...filterOptions.ages.map((a) => ({ value: a, label: a })),
                  ]}
                />
              )}
              <CuteSelect
                value={filterGroup}
                onChange={setFilterGroup}
                tone="amber"
                size="xs"
                menuTitle="Filter Group"
                className="w-full"
                options={[
                  { value: '', label: 'Grp' },
                  ...filterOptions.groups.map((g) => ({ value: g, label: `G: ${g}`, sublabel: `Group ${g}` })),
                ]}
              />
              <CuteSelect
                value={filterUnit}
                onChange={setFilterUnit}
                tone="emerald"
                size="xs"
                menuTitle="Filter Unit"
                className="w-full"
                options={[
                  { value: '', label: 'Unit' },
                  ...filterOptions.units.map((u) => ({ value: u, label: `U: ${u}`, sublabel: `Unit ${u}` })),
                ]}
              />
              <CuteSelect
                value={sortBy}
                onChange={(v) => setSortBy(v as typeof sortBy)}
                tone="violet"
                size="xs"
                menuTitle="Sort Members"
                className="w-full"
                options={[
                  { value: 'format', label: 'Fmt', sublabel: 'Format Order' },
                  { value: 'asc', label: 'A→Z', sublabel: 'Name Ascending' },
                  { value: 'desc', label: 'Z→A', sublabel: 'Name Descending' },
                  { value: 'pct_desc', label: '% ↓', sublabel: 'Highest Progress' },
                  { value: 'pct_asc', label: '% ↑', sublabel: 'Lowest Progress' },
                ]}
              />
            </div>
            <div className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-y-auto lg:max-h-[calc(100vh-175px)] care-scroll pb-1 lg:pb-0">
              {pagination.pageItems.map(({ member, prog }, rowIdx) => {
                const active = selectedRow?.member.id === member.id;
                const checked = selectedIds.has(member.id);
                return (
                  <div
                    key={member.id}
                    className={`shrink-0 lg:w-full flex items-center gap-1.5 px-2 py-1.5 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? `bg-gradient-to-r ${gradClass} text-white border-transparent shadow-sm`
                        : 'bg-white border-purple-100 text-slate-700 hover:border-pink-200'
                    }`}
                    onClick={() => setSelectedMemberId(member.id)}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleSelect(member.id);
                      }}
                      title={checked ? 'Selected (click to unselect)' : 'Click to select'}
                      className={`min-w-[22px] h-5 px-1 rounded-md text-[10px] font-extrabold tabular-nums flex items-center justify-center shrink-0 cursor-pointer border transition-all ${
                        checked
                          ? 'bg-amber-400 border-amber-500 text-indigo-950 shadow-xs'
                          : active
                          ? 'bg-black/25 border-white/40 text-white'
                          : 'bg-purple-50 border-purple-200 text-indigo-900 hover:border-amber-400'
                      }`}
                    >
                      {pagination.startIdx + rowIdx + 1}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-xs font-extrabold truncate">{member.name}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                            active
                              ? 'bg-black/25 border border-white/50 text-white'
                              : 'bg-purple-100 border border-purple-300 text-violet-800'
                          }`}
                        >
                          {prog.pct}%
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full rounded-full bg-black/20 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${active ? 'bg-white' : 'bg-pink-500'}`}
                          style={{ width: `${prog.pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {pagination.totalPages > 1 && (
              <div className="flex items-center justify-between gap-1 pt-1 border-t border-purple-100 text-[10px] font-extrabold">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => pagination.setPage(pagination.page - 1)}
                  className="px-2 py-1 rounded-lg bg-white border border-amber-300 text-indigo-950 disabled:opacity-35 cursor-pointer"
                >
                  Prev
                </button>
                <span className="text-slate-600 tabular-nums">
                  {pagination.startIdx + 1}–{pagination.endIdx} / {pagination.totalItems}
                </span>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => pagination.setPage(pagination.page + 1)}
                  className="px-2 py-1 rounded-lg bg-white border border-amber-300 text-indigo-950 disabled:opacity-35 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>

          {/* Selected Member Progress & Subject/Book 5-Slot Boxes */}
          {selectedRow && (
            <div className="lg:col-span-9 space-y-3.5">
              {/* Selected Member Header + Status Bar (Sticky at top while scrolling subjects!) */}
              <div className="sticky top-0 z-30 care-card rounded-3xl p-3.5 sm:p-4 space-y-2.5 shadow-lg">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold text-slate-800 flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => emitOpenMemberProfile(selectedRow.member)}
                        className="hover:text-violet-700 hover:underline text-left cursor-pointer"
                        title={`Open full profile for ${selectedRow.member.name}`}
                      >
                        {selectedRow.member.name}
                      </button>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-extrabold flex items-center gap-1">
                        <Award className="w-3.5 h-3.5" />
                        {selectedRow.prog.pct}%
                      </span>
                    </h3>
                    <MemberHierarchyBadges
                      member={selectedRow.member}
                      hierarchy={fullHierarchy}
                      compact
                    />
                  </div>
                  <div className="text-xs font-extrabold text-slate-600">
                    <span className="text-emerald-600">{selectedRow.prog.completedItems}</span> /{' '}
                    {selectedRow.prog.totalItems} Subjects Done ·{' '}
                    <span className="text-pink-600">{selectedRow.prog.totalChecks}</span> /{' '}
                    {selectedRow.prog.totalSlots} Stamps
                  </div>
                </div>

                {/* Member Status Bar */}
                <div className="h-3 w-full rounded-full bg-purple-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${gradClass} transition-all duration-500`}
                    style={{ width: `${selectedRow.prog.pct}%` }}
                  />
                </div>

                {/* Section Tabs (Auto-scrolls gently if overflowing, manual scroll supported!) */}
                {sections.length > 1 && (
                  <AutoScrollStrip className="flex items-center gap-1.5 pt-1">
                    {sections.map((sec, idx) => {
                      const sp = selectedRow.prog.perSection[idx];
                      const active = sec.id === activeSection.id;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => setActiveSectionId(sec.id)}
                          className={`shrink-0 px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all cursor-pointer ${
                            active
                              ? `bg-gradient-to-r ${gradClass} text-white shadow-sm`
                              : 'bg-white border border-purple-100 text-slate-600 hover:border-pink-200'
                          }`}
                        >
                          <span>{sec.label}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                              active
                                ? 'bg-black/25 border border-white/50 text-white'
                                : 'bg-purple-100 border border-purple-300 text-violet-800'
                            }`}
                          >
                            {sp?.pct ?? 0}%
                          </span>
                        </button>
                      );
                    })}
                  </AutoScrollStrip>
                )}
              </div>

              {/* Subjects / Books List — Compact Cute & Smart 5-Slot Cards */}
              <div className="space-y-1.5">
                {activeSection.items.map((item) => {
                  const itemSlots = selectedRow.map?.[item.key] || {};
                  const doneCount = SLOTS.filter((s) => itemSlots[s.key]?.checked).length;
                  const itemPct = Math.round((doneCount / SLOTS.length) * 100);
                  const allDone = doneCount === SLOTS.length;

                  return (
                    <div
                      key={item.key}
                      className={`care-card rounded-2xl px-2.5 py-2 space-y-1.5 transition-all ${
                        allDone ? 'border-emerald-300 bg-emerald-50/30' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap sm:flex-nowrap">
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold leading-snug ${
                              allDone
                                ? 'bg-emerald-500 text-white'
                                : 'bg-purple-100/90 text-violet-950'
                            }`}
                          >
                            {item.label}
                          </span>
                          <span className="text-[10px] font-extrabold text-slate-500 shrink-0 tabular-nums">
                            {doneCount}/{SLOTS.length} ({itemPct}%)
                          </span>
                        </div>
                        <div className="w-full sm:w-20 h-1.5 rounded-full bg-purple-100 overflow-hidden shrink-0">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              allDone
                                ? 'bg-emerald-500'
                                : 'bg-gradient-to-r from-pink-500 to-violet-500'
                            }`}
                            style={{ width: `${itemPct}%` }}
                          />
                        </div>
                      </div>

                      {/* 5 Compact Smart Verification Slots */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-1.5">
                        {SLOTS.map((slot) => {
                          const lockedReason =
                            slot.key === 'ov' && !isAdmin
                              ? 'Admin Only'
                              : slot.key === 'sj' && !canEditSJ
                              ? 'Appointed S/J Only'
                              : null;
                          const isConfirmSlot = slot.key === 'sj' || slot.key === 'ov';
                          const actorName = careUser
                            ? resolveActorName(careUser, fullHierarchy.members)
                            : '';

                          return (
                            <AcademySlotBox
                              key={`${selectedRow.member.id}-${item.key}-${slot.key}`}
                              slotKey={slot.key}
                              label={slot.label}
                              accentClass={slot.accent}
                              checkBg={slot.checkBg}
                              data={itemSlots[slot.key]}
                              lockedReason={lockedReason}
                              isConfirmSlot={isConfirmSlot}
                              confirmActorName={actorName}
                              mainZionMembers={fullHierarchy.members.filter(
                                (m) => !m.deleted && m.projectId === selectedRow.member.projectId
                              )}
                              hierarchy={fullHierarchy}
                              onSave={async (nextData) => {
                                if (!careUser || lockedReason) return;
                                await saveAcademySlot(
                                  mode,
                                  selectedRow.member,
                                  item.key,
                                  slot.key,
                                  nextData,
                                  careUser,
                                  actorName
                                );
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
        </>
      )}
    </div>
  );
};

interface AcademySlotBoxProps {
  slotKey: AcademySlotKey;
  label: string;
  accentClass: string;
  checkBg: string;
  data?: AcademySlotData;
  lockedReason?: string | null;
  isConfirmSlot?: boolean;
  confirmActorName?: string;
  mainZionMembers: Member[];
  hierarchy: HierarchyState;
  onSave: (next: AcademySlotData) => Promise<void>;
}

const AcademySlotBox: React.FC<AcademySlotBoxProps> = ({
  slotKey,
  label,
  accentClass,
  checkBg,
  data,
  lockedReason,
  isConfirmSlot = false,
  confirmActorName = '',
  mainZionMembers,
  hierarchy,
  onSave,
}) => {
  const [busy, setBusy] = useState(false);

  const savedName = (data?.name || '').trim();
  const checked = Boolean(data?.checked);
  const checkedAt = data?.checkedAt ?? null;
  const isLocked = Boolean(lockedReason);

  const handleConfirmToggle = async () => {
    if (isLocked) return;
    setBusy(true);
    try {
      if (checked) {
        await onSave({ name: '', checked: false, checkedAt: null });
      } else {
        await onSave({
          name: confirmActorName || 'Leader',
          checked: true,
          checkedAt: Date.now(),
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleMemberPick = async (picked: Member | null) => {
    if (isLocked) return;
    setBusy(true);
    try {
      if (!picked) {
        await onSave({ name: '', checked: false, checkedAt: null });
      } else {
        await onSave({
          name: picked.name,
          checked: true,
          checkedAt: Date.now(),
        });
      }
    } finally {
      setBusy(false);
    }
  };

  const tone =
    slotKey === 'm1'
      ? 'pink'
      : slotKey === 'm2'
      ? 'violet'
      : 'sky';

  const shortLabel =
    slotKey === 'm1'
      ? 'M1'
      : slotKey === 'm2'
      ? 'M2'
      : slotKey === 'm3'
      ? 'M3'
      : slotKey === 'sj'
      ? 'S/J'
      : 'OV';

  return (
    <div
      className={`rounded-xl border px-2 py-1.5 space-y-1 transition-all ${accentClass} ${
        isLocked ? 'opacity-85' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-700 truncate" title={label}>
          {shortLabel} <span className="hidden 2xl:inline normal-case tracking-normal font-bold text-slate-500">· {label}</span>
        </span>
        {isLocked ? (
          <span
            className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-slate-200 border border-slate-400 text-slate-800 text-[8px] font-extrabold shrink-0"
            title={lockedReason || 'Locked'}
          >
            <Lock className="w-2 h-2" />
            {lockedReason === 'Admin Only' ? 'Admin' : 'S/J'}
          </span>
        ) : checked && checkedAt ? (
          <span className="text-[8px] font-bold text-emerald-700 inline-flex items-center gap-0.5 truncate" title={formatStamp(checkedAt)}>
            <Clock className="w-2.5 h-2.5 shrink-0" />
            {formatStamp(checkedAt)}
          </span>
        ) : null}
      </div>

      {isConfirmSlot ? (
        /* Saengdonim/Jibsanim & Overseer: Slim 1-Click Confirm */
        <div className="flex items-center gap-1">
          {savedName && checked && (
            <div
              className="flex-1 min-w-0 px-1.5 py-1 rounded-lg bg-white border border-emerald-400 text-[10px] font-extrabold text-indigo-950 flex items-center gap-1 truncate"
              title={savedName}
            >
              <Check className="w-3 h-3 text-emerald-600 shrink-0 stroke-[3]" />
              <span className="truncate">{savedName}</span>
            </div>
          )}
          {!isLocked ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleConfirmToggle}
              className={`${checked && savedName ? 'px-1.5 py-1' : 'w-full py-1 px-2'} rounded-lg text-[10px] font-extrabold flex items-center justify-center gap-1 transition-all cursor-pointer disabled:opacity-50 shrink-0 ${
                checked
                  ? 'bg-slate-100 hover:bg-rose-50 border border-slate-300 hover:border-rose-400 text-slate-700 hover:text-rose-700'
                  : `${checkBg} text-white shadow-xs hover:brightness-110`
              }`}
              title={
                checked
                  ? 'Click to undo confirmation'
                  : `Confirm & stamp as ${confirmActorName || 'Leader'}`
              }
            >
              {busy ? (
                '...'
              ) : checked ? (
                'Undo'
              ) : (
                <>
                  <Check className="w-3 h-3 stroke-[3]" />
                  Confirm
                </>
              )}
            </button>
          ) : !savedName ? (
            <div className="w-full px-1.5 py-1 rounded-lg bg-slate-100 border border-slate-300 text-[9px] font-bold text-slate-500 text-center">
              Locked
            </div>
          ) : null}
        </div>
      ) : (
        /* Member 1 / Member 2 / Member 3: Compact Search Picker */
        <div className="flex items-center gap-1">
          <MemberSearchPicker
            value={savedName}
            onSelect={handleMemberPick}
            members={mainZionMembers}
            hierarchy={hierarchy}
            tone={tone}
            placeholder="Member..."
            disabled={busy || isLocked}
          />
          <span
            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
              checked
                ? `${checkBg} text-white shadow-xs`
                : 'bg-slate-100 border-slate-300'
            }`}
            title={checked ? 'Confirmed' : 'Select member to confirm'}
          >
            {checked && <Check className="w-3 h-3 stroke-[3]" />}
          </span>
        </div>
      )}
    </div>
  );
};
