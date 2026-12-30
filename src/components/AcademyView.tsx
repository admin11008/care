import React, { useEffect, useMemo, useState } from 'react';
import { useCare } from '../context/CareContext';
import { resolveActorName, saveAcademySlot } from '../services/careService';
import type {
  AcademySlotData,
  AcademySlotKey,
  AcademySubjectSlots,
  HierarchyState,
  Member,
} from '../types/care';
import { getMemberHierarchyFields, memberMatchesSearch } from '../utils/scope';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import { MemberSearchPicker } from './MemberSearchPicker';
import { PaginationBar, usePagination } from './PaginationBar';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { AutoScrollStrip } from './AutoScrollStrip';
import { CuteSelect } from './CuteSelect';
import { StickyTableScroll } from './StickyTableScroll';
import { getAgeOrderIndex, stripPrefixNum } from '../utils/ordering';
import {
  Award,
  BookOpen,
  Check,
  Clock,
  GraduationCap,
  LayoutGrid,
  Lock,
  Search,
  Table2,
  User,
} from 'lucide-react';

interface AcademyViewProps {
  mode: 'elohim' | 'preachingAcademy';
  scope: ScopeSelection;
}

interface AcademySection {
  id: string;
  label: string;
  shortLabel: string;
  items: { key: string; label: string }[];
}

const SLOTS: { key: AcademySlotKey; label: string; short: string; accent: string; checkBg: string }[] = [
  { key: 'm1', label: 'Member 1', short: 'M1', accent: 'border-pink-200 bg-pink-50/40', checkBg: 'bg-pink-500 border-pink-500' },
  { key: 'm2', label: 'Member 2', short: 'M2', accent: 'border-violet-200 bg-violet-50/40', checkBg: 'bg-violet-500 border-violet-500' },
  { key: 'm3', label: 'Member 3', short: 'M3', accent: 'border-sky-200 bg-sky-50/40', checkBg: 'bg-sky-500 border-sky-500' },
  { key: 'sj', label: 'Saengdonim / Jibsanim', short: 'S/J', accent: 'border-amber-200 bg-amber-50/40', checkBg: 'bg-amber-500 border-amber-500' },
  { key: 'ov', label: 'Overseer', short: 'OV', accent: 'border-emerald-200 bg-emerald-50/40', checkBg: 'bg-emerald-500 border-emerald-500' },
];

const ELOHIM_SECTIONS: AcademySection[] = [
  ...Array.from({ length: 5 }, (_, lvlIdx) => ({
    id: `L${lvlIdx + 1}`,
    label: `Level ${lvlIdx + 1}`,
    shortLabel: `L${lvlIdx + 1}`,
    items: Array.from({ length: 10 }, (_, sIdx) => ({
      key: `L${lvlIdx + 1}_S${sIdx + 1}`,
      label: `Subject ${sIdx + 1}`,
    })),
  })),
  {
    id: 'SM',
    label: 'Staff of Moses',
    shortLabel: 'Staff of Moses',
    items: Array.from({ length: 20 }, (_, sIdx) => ({
      key: `SM_S${sIdx + 1}`,
      label: `Subject ${sIdx + 1}`,
    })),
  },
];

const PREACHING_ACADEMY_SECTIONS: AcademySection[] = Array.from({ length: 12 }, (_, bIdx) => ({
  id: `B${bIdx + 1}`,
  label: `Book ${bIdx + 1}`,
  shortLabel: `B${bIdx + 1}`,
  items: Array.from({ length: 10 }, (_, sIdx) => ({
    key: `B${bIdx + 1}_S${sIdx + 1}`,
    label: `Subject ${sIdx + 1}`,
  })),
}));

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

export const AcademyView: React.FC<AcademyViewProps> = ({ mode, scope }) => {
  const { careUser, scopedHierarchy, fullHierarchy, academiesByMember } = useCare();
  const sections = mode === 'elohim' ? ELOHIM_SECTIONS : PREACHING_ACADEMY_SECTIONS;

  const [view, setViewState] = useState<'input' | 'summary'>(() => {
    try {
      const saved = localStorage.getItem(`care_academy_view_${mode}`);
      if (saved === 'input' || saved === 'summary') return saved;
    } catch {}
    return 'input';
  });
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'format' | 'asc' | 'desc' | 'pct_desc' | 'pct_asc'>('format');
  const [filterAge, setFilterAge] = useState('');
  const [filterGroup, setFilterGroup] = useState('');
  const [filterUnit, setFilterUnit] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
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
      localStorage.setItem(`care_academy_view_${mode}`, next);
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
      return { member, map, prog };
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
    if (sortBy === 'asc') return [...list].sort((a, b) => a.member.name.localeCompare(b.member.name));
    if (sortBy === 'desc') return [...list].sort((a, b) => b.member.name.localeCompare(a.member.name));
    if (sortBy === 'pct_desc') return [...list].sort((a, b) => b.prog.pct - a.prog.pct);
    if (sortBy === 'pct_asc') return [...list].sort((a, b) => a.prog.pct - b.prog.pct);
    return list;
  }, [scopedMembers, academiesByMember, mode, sections, search, filterAge, filterGroup, filterUnit, sortBy, fullHierarchy]);

  const acadResetKey = `${mode}|${scope.projectId}|${scope.areaId}|${scope.ageId}|${scope.groupId}|${scope.unitId}|${search}|${filterAge}|${filterGroup}|${filterUnit}|${sortBy}`;
  const pagination = usePagination(memberRows, 50, acadResetKey);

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
    ? 'Level 1–5 (10 Subjects each) + Staff of Moses (20 Subjects)'
    : 'Book 1 – Book 12 (10 Subjects each)';
  const gradClass = isElohim
    ? 'from-indigo-950 via-purple-900 to-amber-800'
    : 'from-emerald-950 via-teal-900 to-indigo-950';

  return (
    <div className="space-y-4">
      {/* Header + Overall Status Bar */}
      <div className="care-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${gradClass} text-white flex items-center justify-center shadow-md shrink-0`}
            >
              {isElohim ? <GraduationCap className="w-6 h-6" /> : <BookOpen className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-800">{title}</h2>
              <p className="text-xs text-slate-500 font-medium">{subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name / Life No..."
                className="w-full sm:w-44 pl-9 pr-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-pink-400"
              />
            </div>

            <div className="inline-flex p-1 rounded-xl bg-purple-50 border border-purple-100">
              <button
                type="button"
                onClick={() => setView('input')}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1 cursor-pointer ${
                  view === 'input' ? 'bg-white text-violet-700 shadow-xs' : 'text-slate-500'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Input
              </button>
              <button
                type="button"
                onClick={() => setView('summary')}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1 cursor-pointer ${
                  view === 'summary' ? 'bg-white text-pink-600 shadow-xs' : 'text-slate-500'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Summary
              </button>
            </div>
          </div>
        </div>

        {/* Overall KPI & Animated Status Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
          <div className="rounded-2xl bg-white border border-purple-100 p-3">
            <p className="text-[10px] font-bold text-slate-400 uppercase">Members</p>
            <p className="text-xl font-extrabold text-slate-800">{memberRows.length}</p>
          </div>
          <div className="rounded-2xl bg-white border border-purple-100 p-3">
            <p className="text-[10px] font-bold text-slate-400 uppercase">Overall Progress</p>
            <p className="text-xl font-extrabold text-violet-600">{overallStats.avgPct}%</p>
          </div>
          <div className="rounded-2xl bg-white border border-purple-100 p-3">
            <p className="text-[10px] font-bold text-slate-400 uppercase">
              Completed Subjects (5/5)
            </p>
            <p className="text-xl font-extrabold text-emerald-600">{overallStats.totalCompleted}</p>
          </div>
          <div className="rounded-2xl bg-white border border-purple-100 p-3">
            <p className="text-[10px] font-bold text-slate-400 uppercase">Total Stamps</p>
            <p className="text-xl font-extrabold text-pink-600">{overallStats.totalChecks}</p>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-500">
            <span>Scope Completion Status Bar</span>
            <span className="text-violet-700">{overallStats.avgPct}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-purple-100 overflow-hidden">
            <div
              className={`h-full rounded-full bg-gradient-to-r ${gradClass} transition-all duration-700`}
              style={{ width: `${overallStats.avgPct}%` }}
            />
          </div>
        </div>
      </div>

      {memberRows.length === 0 ? (
        <div className="care-card rounded-3xl p-10 text-center text-xs font-bold text-slate-400">
          No members found in current scope.
        </div>
      ) : view === 'summary' ? (
        /* SUMMARY TABLE VIEW */
        <div className="rounded-3xl bg-white border border-purple-100 shadow-sm overflow-x-clip">
          <StickyTableScroll>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className={`bg-gradient-to-r ${gradClass} text-white`}>
                  <th className="sticky left-0 z-20 bg-indigo-600 px-3.5 py-3 text-left font-extrabold sticky-col-shadow">
                    Member
                  </th>
                  <th className="px-2.5 py-3 text-left font-extrabold">Main Zion</th>
                  <th className="px-2.5 py-3 text-left font-extrabold">Zion</th>
                  <th className="px-2.5 py-3 text-left font-extrabold">Unit</th>
                  {sections.map((sec) => (
                    <th key={sec.id} className="px-2.5 py-3 text-center font-extrabold whitespace-nowrap">
                      {sec.shortLabel}
                    </th>
                  ))}
                  <th className="px-3 py-3 text-center font-extrabold">Completed</th>
                  <th className="px-3 py-3 text-left font-extrabold min-w-[140px]">Progress</th>
                </tr>
              </thead>
              <tbody>
                {pagination.pageItems.map(({ member, prog }) => {
                  const f = getMemberHierarchyFields(member, fullHierarchy);
                  return (
                    <tr
                      key={member.id}
                      onClick={() => {
                        setSelectedMemberId(member.id);
                        setView('input');
                      }}
                      className="border-b border-purple-50 hover:bg-pink-50/40 cursor-pointer transition-colors"
                    >
                      <td className="sticky left-0 z-10 bg-white px-3.5 py-2.5 font-extrabold text-slate-800 whitespace-nowrap sticky-col-shadow">
                        {member.name}
                      </td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap text-pink-700 font-bold">
                        {f.project}
                      </td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap text-violet-700 font-bold">
                        {f.area}
                      </td>
                      <td className="px-2.5 py-2.5 whitespace-nowrap text-emerald-700 font-bold">
                        {stripPrefixNum(f.unit)}
                      </td>
                      {prog.perSection.map((sp) => (
                        <td key={sp.id} className="px-2.5 py-2.5 text-center whitespace-nowrap">
                          <span className="font-extrabold text-slate-700">{sp.pct}%</span>
                          <span className="text-[10px] text-slate-400 ml-1">
                            ({sp.completed}/{sp.total})
                          </span>
                        </td>
                      ))}
                      <td className="px-3 py-2.5 text-center font-extrabold text-emerald-600">
                        {prog.completedItems}/{prog.totalItems}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-purple-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full bg-gradient-to-r ${gradClass}`}
                              style={{ width: `${prog.pct}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-extrabold text-violet-700 w-9 text-right">
                            {prog.pct}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </StickyTableScroll>
          <PaginationBar
            page={pagination.page}
            pageSize={pagination.pageSize}
            totalItems={pagination.totalItems}
            totalPages={pagination.totalPages}
            startIdx={pagination.startIdx}
            endIdx={pagination.endIdx}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
            className="m-2"
          />
        </div>
      ) : (
        /* INPUT / DETAIL VIEW: Member Sidebar (PC) / Horizontal Pills (Phone) + Subject/Book Cards */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Member Picker (sticky on PC while scrolling Subjects/Books!) */}
          <div className="lg:col-span-3 lg:sticky lg:top-2 lg:self-start z-20 care-card rounded-3xl p-3 space-y-2 shadow-md">
            <div className="flex items-center justify-between gap-1 px-0.5">
              <p className="text-[11px] font-extrabold text-slate-600 uppercase flex items-center gap-1">
                <User className="w-3.5 h-3.5 text-pink-500" />
                Members ({memberRows.length})
              </p>
              <label className="inline-flex items-center gap-1 text-[10px] font-extrabold text-indigo-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleSelectAll}
                  className="w-3.5 h-3.5 accent-amber-500 cursor-pointer"
                />
                {selectedIds.size > 0 ? `Sel (${selectedIds.size})` : 'All'}
              </label>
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
              {pagination.pageItems.map(({ member, prog }) => {
                const active = selectedRow?.member.id === member.id;
                const checked = selectedIds.has(member.id);
                return (
                  <div
                    key={member.id}
                    className={`shrink-0 lg:w-full flex items-center gap-1.5 px-2.5 py-2 rounded-2xl border transition-all cursor-pointer ${
                      active
                        ? `bg-gradient-to-r ${gradClass} text-white border-transparent shadow-md`
                        : 'bg-white border-purple-100 text-slate-700 hover:border-pink-200'
                    }`}
                    onClick={() => setSelectedMemberId(member.id)}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => toggleSelect(member.id)}
                      className="w-3.5 h-3.5 accent-amber-400 cursor-pointer shrink-0"
                    />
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
                    <h3 className="text-base font-extrabold text-slate-800 flex items-center gap-2">
                      {selectedRow.member.name}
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

              {/* Subjects / Books List with 5 Name + Checkbox + Stamp Boxes */}
              <div className="space-y-2.5">
                {activeSection.items.map((item) => {
                  const itemSlots = selectedRow.map?.[item.key] || {};
                  const doneCount = SLOTS.filter((s) => itemSlots[s.key]?.checked).length;
                  const itemPct = Math.round((doneCount / SLOTS.length) * 100);
                  const allDone = doneCount === SLOTS.length;

                  return (
                    <div
                      key={item.key}
                      className={`care-card rounded-2xl p-3.5 space-y-2.5 transition-all ${
                        allDone ? 'border-emerald-300 bg-emerald-50/30' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2.5 py-1 rounded-xl text-xs font-extrabold ${
                              allDone
                                ? 'bg-emerald-500 text-white'
                                : 'bg-purple-100 text-violet-800'
                            }`}
                          >
                            {`${activeSection.label} · ${item.label}`}
                          </span>
                          <span className="text-[11px] font-extrabold text-slate-500">
                            {doneCount} / {SLOTS.length} ({itemPct}%)
                          </span>
                        </div>
                        <div className="w-24 sm:w-32 h-2 rounded-full bg-purple-100 overflow-hidden">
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

                      {/* 5 Verification Slot Boxes */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2">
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

  return (
    <div
      className={`rounded-xl border p-2 space-y-1.5 transition-all ${accentClass} ${
        isLocked ? 'opacity-85' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] font-extrabold text-slate-600 truncate" title={label}>
          {label}
        </span>
        {isLocked && (
          <span
            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-200 border border-slate-400 text-slate-800 text-[9px] font-extrabold shrink-0"
            title={lockedReason || 'Locked'}
          >
            <Lock className="w-2.5 h-2.5" />
            {lockedReason}
          </span>
        )}
      </div>

      {isConfirmSlot ? (
        /* Saengdonim/Jibsanim & Overseer: 1-Click Confirm with Linked Member Name + Stamp */
        <div className="space-y-1.5">
          {savedName && checked && (
            <div className="px-2 py-1 rounded-lg bg-white border border-emerald-400 text-[11px] font-extrabold text-indigo-950 flex items-center gap-1.5 truncate">
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 stroke-[3]" />
              <span className="truncate">{savedName}</span>
            </div>
          )}
          {!isLocked ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleConfirmToggle}
              className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 ${
                checked
                  ? 'bg-slate-100 hover:bg-rose-50 border border-slate-300 hover:border-rose-400 text-slate-700 hover:text-rose-700'
                  : `${checkBg} text-white shadow-xs hover:brightness-110`
              }`}
              title={
                checked
                  ? 'Click to remove confirmation stamp'
                  : `Confirm & stamp as ${confirmActorName || 'Leader'}`
              }
            >
              {busy ? (
                'Saving...'
              ) : checked ? (
                'Undo Confirm'
              ) : (
                <>
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                  Confirm
                </>
              )}
            </button>
          ) : !savedName ? (
            <div className="px-2 py-1.5 rounded-lg bg-slate-100 border border-slate-300 text-[10px] font-bold text-slate-500 text-center">
              Waiting for confirmation
            </div>
          ) : null}
        </div>
      ) : (
        /* Member 1 / Member 2 / Member 3: Strict Main-Zion Members-list Search Picker */
        <div className="flex items-center gap-1.5">
          <MemberSearchPicker
            value={savedName}
            onSelect={handleMemberPick}
            members={mainZionMembers}
            hierarchy={hierarchy}
            tone={tone}
            placeholder="Select member..."
            disabled={busy || isLocked}
          />
          <span
            className={`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 ${
              checked
                ? `${checkBg} text-white shadow-xs`
                : 'bg-slate-100 border-slate-300'
            }`}
            title={checked ? 'Confirmed' : 'Select member from list to confirm'}
          >
            {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
          </span>
        </div>
      )}

      {/* Stamp right under Name */}
      {checked && checkedAt ? (
        <p className="text-[10px] font-bold text-emerald-700 flex items-center gap-1 truncate">
          <Clock className="w-3 h-3 shrink-0" />
          {formatStamp(checkedAt)}
        </p>
      ) : (
        <p className="text-[10px] font-bold text-slate-500 truncate">No stamp yet</p>
      )}
    </div>
  );
};
