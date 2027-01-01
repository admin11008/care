import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import type {
  AcademySlotKey,
  AcademySubjectSlots,
  CustomStudySubjectDef,
} from '../types/care';
import {
  ELOHIM_SECTIONS,
  PREACHING_ACADEMY_SECTIONS,
  type AcademySectionDef,
} from '../utils/academies';
import { MemberAvatar } from './MemberAvatar';
import {
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Download,
  GraduationCap,
  LogOut,
  Moon,
  Search,
  Sparkles,
  Sun,
  UserCheck,
} from 'lucide-react';

interface MemberAcademyPortalProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onInstallClick?: () => void;
}

const SLOTS: {
  key: AcademySlotKey;
  label: string;
  short: string;
  checkedCls: string;
  uncheckedCls: string;
}[] = [
  {
    key: 'm1',
    label: 'Member 1',
    short: 'M1',
    checkedCls: 'bg-pink-50 border-pink-400 text-pink-900',
    uncheckedCls: 'bg-white/70 border-slate-200 text-slate-400',
  },
  {
    key: 'm2',
    label: 'Member 2',
    short: 'M2',
    checkedCls: 'bg-violet-50 border-violet-400 text-violet-900',
    uncheckedCls: 'bg-white/70 border-slate-200 text-slate-400',
  },
  {
    key: 'm3',
    label: 'Member 3',
    short: 'M3',
    checkedCls: 'bg-sky-50 border-sky-400 text-sky-900',
    uncheckedCls: 'bg-white/70 border-slate-200 text-slate-400',
  },
  {
    key: 'teacher',
    label: 'Teacher',
    short: 'TCH',
    checkedCls: 'bg-cyan-50 border-cyan-500 text-cyan-950',
    uncheckedCls: 'bg-white/70 border-slate-200 text-slate-400',
  },
  {
    key: 'leader',
    label: 'Leader',
    short: 'LDR',
    checkedCls: 'bg-indigo-50 border-indigo-500 text-indigo-950',
    uncheckedCls: 'bg-white/70 border-slate-200 text-slate-400',
  },
  {
    key: 'sj',
    label: 'Saengdo / Jibsanim',
    short: 'S/J',
    checkedCls: 'bg-amber-50 border-amber-500 text-amber-950',
    uncheckedCls: 'bg-white/70 border-slate-200 text-slate-400',
  },
  {
    key: 'ov',
    label: 'Overseer',
    short: 'OV',
    checkedCls: 'bg-emerald-50 border-emerald-500 text-emerald-950',
    uncheckedCls: 'bg-white/70 border-slate-200 text-slate-400',
  },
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

function mergeCustomSections(
  baseSections: AcademySectionDef[],
  customSubjects: CustomStudySubjectDef[],
  mode: 'elohim' | 'preachingAcademy'
): AcademySectionDef[] {
  const merged: AcademySectionDef[] = baseSections.map((sec) => ({
    ...sec,
    items: [...sec.items],
  }));
  const byLabel = new Map<string, AcademySectionDef>();
  merged.forEach((sec) => byLabel.set(sec.label.toLowerCase(), sec));

  customSubjects
    .filter((s) => s.categoryId === mode)
    .forEach((sub) => {
      const secLabel = (sub.sectionLabel || 'Custom').trim();
      const key = secLabel.toLowerCase();
      let target = byLabel.get(key);
      if (!target) {
        const short = secLabel
          .split(/\s+/)
          .map((w) => w[0] || '')
          .join('')
          .toUpperCase()
          .slice(0, 4);
        target = {
          id: `CS_${secLabel.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 18)}`,
          label: secLabel,
          shortLabel: secLabel.length <= 6 ? secLabel : short || 'NEW',
          items: [],
        };
        merged.push(target);
        byLabel.set(key, target);
      }
      if (!target.items.some((it) => it.key === sub.subjectKey)) {
        target.items.push({ key: sub.subjectKey, label: sub.subjectLabel });
      }
    });

  return merged;
}

function computeProgress(
  data: Record<string, AcademySubjectSlots> | undefined,
  sections: AcademySectionDef[]
) {
  let totalItems = 0;
  let completedItems = 0;
  let inProgressItems = 0;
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
      else if (itemChecks > 0) inProgressItems += 1;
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
    inProgressItems,
    totalChecks,
    totalSlots,
    pct: totalSlots ? Math.round((totalChecks / totalSlots) * 100) : 0,
    perSection,
  };
}

export const MemberAcademyPortal: React.FC<MemberAcademyPortalProps> = ({
  theme,
  onToggleTheme,
  onInstallClick,
}) => {
  const { careUser, fullHierarchy, academiesByMember, dataLoading, logout } = useCare();
  const [activeAcademy, setActiveAcademy] = useState<'elohim' | 'preachingAcademy'>('elohim');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'in_progress' | 'not_started'>('all');
  const [search, setSearch] = useState('');
  const [customSubjects, setCustomSubjects] = useState<CustomStudySubjectDef[]>([]);

  // Subscribe only to custom studySubjects so Elohim/Preaching Academy custom subjects stay in sync
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'studySubjects'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as Omit<CustomStudySubjectDef, 'id'>),
          id: d.id,
        }));
        setCustomSubjects(list);
      },
      () => {
        setCustomSubjects([]);
      }
    );
    return () => unsub();
  }, []);

  const linkedMemberId = careUser?.linkedMemberId || '';
  const member = useMemo(
    () => fullHierarchy.members.find((m) => m.id === linkedMemberId) || null,
    [fullHierarchy.members, linkedMemberId]
  );
  const academyRecord = linkedMemberId ? academiesByMember[linkedMemberId] : undefined;

  const elohimSections = useMemo(
    () => mergeCustomSections(ELOHIM_SECTIONS, customSubjects, 'elohim'),
    [customSubjects]
  );
  const preachingSections = useMemo(
    () => mergeCustomSections(PREACHING_ACADEMY_SECTIONS, customSubjects, 'preachingAcademy'),
    [customSubjects]
  );

  const elohimProgress = useMemo(
    () => computeProgress(academyRecord?.elohim, elohimSections),
    [academyRecord?.elohim, elohimSections]
  );
  const preachingProgress = useMemo(
    () => computeProgress(academyRecord?.preachingAcademy, preachingSections),
    [academyRecord?.preachingAcademy, preachingSections]
  );

  const activeSections = activeAcademy === 'elohim' ? elohimSections : preachingSections;
  const activeData = activeAcademy === 'elohim' ? academyRecord?.elohim : academyRecord?.preachingAcademy;
  const activeProgress = activeAcademy === 'elohim' ? elohimProgress : preachingProgress;

  const displayName = member?.name || careUser?.linkedMemberName || careUser?.displayName || 'Member';

  const visibleSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeSections
      .filter((sec) => selectedSectionId === 'all' || sec.id === selectedSectionId)
      .map((sec) => {
        const items = sec.items.filter((item) => {
          if (q && !item.label.toLowerCase().includes(q) && !sec.label.toLowerCase().includes(q)) {
            return false;
          }
          const slots = activeData?.[item.key];
          let checkedCount = 0;
          SLOTS.forEach((s) => {
            if (slots?.[s.key]?.checked) checkedCount += 1;
          });
          if (statusFilter === 'completed') return checkedCount === SLOTS.length;
          if (statusFilter === 'in_progress') return checkedCount > 0 && checkedCount < SLOTS.length;
          if (statusFilter === 'not_started') return checkedCount === 0;
          return true;
        });
        return { ...sec, items };
      })
      .filter((sec) => sec.items.length > 0);
  }, [activeSections, activeData, selectedSectionId, statusFilter, search]);

  const handleSwitchAcademy = (next: 'elohim' | 'preachingAcademy') => {
    setActiveAcademy(next);
    setSelectedSectionId('all');
  };

  return (
    <div className="min-h-screen pb-10">
      {/* Clean Royal Header for Confirmed Member */}
      <header className="relative z-30 care-header">
        <div className="w-full max-w-5xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <img
              src="/care-icon.svg?v=3"
              alt="Care"
              className="w-10 h-10 rounded-2xl shadow-md border-2 border-amber-400/70"
            />
            <div>
              <h1 className="text-xl font-black care-gradient-text leading-none tracking-wider">
                CARE
              </h1>
              <p className="text-[10px] font-bold text-amber-700 leading-tight mt-0.5">
                My Academy Status
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              className="w-9 h-9 rounded-xl care-icon-btn flex items-center justify-center cursor-pointer shrink-0"
              aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-300" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            {onInstallClick && (
              <button
                type="button"
                onClick={onInstallClick}
                className="care-btn-primary px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
                title="Install Care App"
              >
                <Download className="w-3.5 h-3.5 text-amber-300" />
                <span className="hidden sm:inline">Install</span>
              </button>
            )}
            <div className="hidden sm:block text-right">
              <p className="text-xs font-extrabold text-indigo-950 leading-tight">
                {displayName}
              </p>
              <p className="text-[10px] font-bold text-teal-700 uppercase tracking-wider">
                Member
              </p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="p-2 rounded-xl care-icon-btn hover:bg-rose-50 hover:text-rose-700 hover:border-rose-400 transition-colors cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="w-full max-w-5xl mx-auto px-3 sm:px-6 pt-4 space-y-4">
        {/* Member Identity Banner */}
        <div className="care-card rounded-3xl p-4 sm:p-5 border-2 border-amber-300/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <MemberAvatar name={displayName} photo={member?.photo} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-black text-indigo-950 truncate">
                  {displayName}
                </h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-teal-100 border border-teal-400 text-teal-900 text-[10px] font-extrabold uppercase">
                  <UserCheck className="w-3 h-3" />
                  Confirmed Member
                </span>
              </div>
              <p className="text-xs font-semibold text-slate-500 mt-0.5 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                Elohim Academy &amp; Preaching Academy Personal Status
              </p>
            </div>
          </div>

          {academyRecord?.updatedAt && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50/80 border border-purple-200 text-[11px] font-bold text-purple-900 self-start sm:self-center shrink-0">
              <Clock className="w-3.5 h-3.5 text-purple-600" />
              Updated {formatStamp(academyRecord.updatedAt)}
            </div>
          )}
        </div>

        {/* Two Academy Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Elohim Academy Card */}
          <button
            type="button"
            onClick={() => handleSwitchAcademy('elohim')}
            className={`text-left care-card rounded-3xl p-4 sm:p-5 transition-all cursor-pointer border-2 ${
              activeAcademy === 'elohim'
                ? 'border-purple-500 shadow-lg ring-2 ring-purple-200/70'
                : 'border-transparent hover:border-purple-200'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-900 via-purple-800 to-pink-700 text-white flex items-center justify-center shadow-sm">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-black text-indigo-950">Elohim Academy</p>
                  <p className="text-[11px] font-semibold text-slate-500">
                    Levels 1–5 &amp; Staff of Moses
                  </p>
                </div>
              </div>
              <span className="text-xl font-black text-purple-800 tabular-nums">
                {elohimProgress.pct}%
              </span>
            </div>

            <div className="mt-3.5 h-2.5 w-full rounded-full bg-purple-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-700 via-purple-600 to-pink-500 transition-all duration-500"
                style={{ width: `${elohimProgress.pct}%` }}
              />
            </div>

            <div className="mt-2.5 flex items-center justify-between text-[11px] font-bold text-slate-600">
              <span>
                Completed:{' '}
                <strong className="text-emerald-700 tabular-nums">
                  {elohimProgress.completedItems}
                </strong>{' '}
                / {elohimProgress.totalItems} subjects
              </span>
              <span className="tabular-nums text-purple-800">
                {elohimProgress.totalChecks} / {elohimProgress.totalSlots} stamps
              </span>
            </div>
          </button>

          {/* Preaching Academy Card */}
          <button
            type="button"
            onClick={() => handleSwitchAcademy('preachingAcademy')}
            className={`text-left care-card rounded-3xl p-4 sm:p-5 transition-all cursor-pointer border-2 ${
              activeAcademy === 'preachingAcademy'
                ? 'border-teal-500 shadow-lg ring-2 ring-teal-200/70'
                : 'border-transparent hover:border-teal-200'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-teal-700 via-emerald-700 to-sky-700 text-white flex items-center justify-center shadow-sm">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-black text-indigo-950">Preaching Academy</p>
                  <p className="text-[11px] font-semibold text-slate-500">Books 1–8</p>
                </div>
              </div>
              <span className="text-xl font-black text-teal-800 tabular-nums">
                {preachingProgress.pct}%
              </span>
            </div>

            <div className="mt-3.5 h-2.5 w-full rounded-full bg-teal-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal-600 via-emerald-500 to-sky-500 transition-all duration-500"
                style={{ width: `${preachingProgress.pct}%` }}
              />
            </div>

            <div className="mt-2.5 flex items-center justify-between text-[11px] font-bold text-slate-600">
              <span>
                Completed:{' '}
                <strong className="text-emerald-700 tabular-nums">
                  {preachingProgress.completedItems}
                </strong>{' '}
                / {preachingProgress.totalItems} subjects
              </span>
              <span className="tabular-nums text-teal-800">
                {preachingProgress.totalChecks} / {preachingProgress.totalSlots} stamps
              </span>
            </div>
          </button>
        </div>

        {/* Section Filter Bar + Search + Status Filter */}
        <div className="care-card rounded-3xl p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedSectionId('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                selectedSectionId === 'all'
                  ? 'bg-indigo-950 text-amber-200 border-amber-400 shadow-xs'
                  : 'bg-white border-slate-200 text-slate-700 hover:border-purple-300'
              }`}
            >
              All ({activeProgress.pct}%)
            </button>
            {activeSections.map((sec) => {
              const stat = activeProgress.perSection.find((p) => p.id === sec.id);
              const isSelected = selectedSectionId === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setSelectedSectionId(sec.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? activeAcademy === 'elohim'
                        ? 'bg-purple-700 text-white border-purple-800 shadow-xs'
                        : 'bg-teal-700 text-white border-teal-800 shadow-xs'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-purple-300'
                  }`}
                >
                  <span>{sec.shortLabel}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] tabular-nums ${
                      isSelected
                        ? 'bg-white/20 text-white'
                        : stat && stat.pct === 100
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {stat?.pct ?? 0}%
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search subject..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white border border-purple-200/80 focus:border-purple-500 outline-none text-xs font-semibold text-indigo-950"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'completed', label: 'Completed' },
                  { id: 'in_progress', label: 'In Progress' },
                  { id: 'not_started', label: 'Not Started' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border transition-all cursor-pointer ${
                    statusFilter === f.id
                      ? 'bg-amber-400 text-indigo-950 border-amber-500'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-amber-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Subjects Status List */}
        {dataLoading ? (
          <div className="care-card rounded-3xl p-8 flex items-center justify-center gap-3 text-xs font-extrabold text-violet-800">
            <span className="w-4 h-4 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
            Loading your academy status...
          </div>
        ) : visibleSections.length === 0 ? (
          <div className="care-card rounded-3xl p-8 text-center space-y-2">
            <Award className="w-8 h-8 text-amber-500 mx-auto" />
            <p className="text-sm font-extrabold text-indigo-950">No matching subjects</p>
            <p className="text-xs font-medium text-slate-500">
              Try changing the section or status filter above.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {visibleSections.map((sec) => {
              const secStat = activeProgress.perSection.find((p) => p.id === sec.id);
              return (
                <div key={sec.id} className="care-card rounded-3xl p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-purple-100">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-1 rounded-xl text-xs font-black text-white ${
                          activeAcademy === 'elohim'
                            ? 'bg-gradient-to-r from-indigo-900 to-purple-700'
                            : 'bg-gradient-to-r from-teal-700 to-emerald-600'
                        }`}
                      >
                        {sec.shortLabel}
                      </span>
                      <h3 className="text-sm sm:text-base font-black text-indigo-950">
                        {sec.label}
                      </h3>
                    </div>
                    {secStat && (
                      <span className="text-xs font-extrabold text-slate-600 tabular-nums">
                        {secStat.completed}/{secStat.total} done · {secStat.pct}%
                      </span>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {sec.items.map((item) => {
                      const slots = activeData?.[item.key];
                      const checkedCount = SLOTS.reduce(
                        (acc, s) => acc + (slots?.[s.key]?.checked ? 1 : 0),
                        0
                      );
                      const isDone = checkedCount === SLOTS.length;

                      return (
                        <div
                          key={item.key}
                          className={`rounded-2xl p-3 border transition-colors ${
                            isDone
                              ? 'bg-emerald-50/55 border-emerald-300'
                              : checkedCount > 0
                              ? 'bg-amber-50/35 border-amber-200'
                              : 'bg-slate-50/60 border-slate-200/80'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 mb-2">
                            <p className="text-xs sm:text-sm font-extrabold text-indigo-950 leading-snug">
                              {item.label}
                            </p>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 tabular-nums border ${
                                isDone
                                  ? 'bg-emerald-100 border-emerald-400 text-emerald-800'
                                  : checkedCount > 0
                                  ? 'bg-amber-100 border-amber-400 text-amber-900'
                                  : 'bg-white border-slate-200 text-slate-500'
                              }`}
                            >
                              {isDone && <CheckCircle2 className="w-3 h-3" />}
                              {checkedCount}/{SLOTS.length}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
                            {SLOTS.map((slot) => {
                              const data = slots?.[slot.key];
                              const checked = Boolean(data?.checked);
                              return (
                                <div
                                  key={slot.key}
                                  className={`rounded-xl px-2 py-1.5 border text-[10px] ${
                                    checked ? slot.checkedCls : slot.uncheckedCls
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-black uppercase tracking-tight">
                                      {slot.short}
                                    </span>
                                    {checked ? (
                                      <Check className="w-3 h-3 shrink-0" />
                                    ) : (
                                      <span className="text-[9px] opacity-60">—</span>
                                    )}
                                  </div>
                                  {checked && data?.name ? (
                                    <p
                                      className="font-bold truncate mt-0.5 text-[10px]"
                                      title={data.name}
                                    >
                                      {data.name}
                                    </p>
                                  ) : (
                                    <p className="text-[9px] opacity-60 mt-0.5">
                                      {checked ? 'Confirmed' : 'Pending'}
                                    </p>
                                  )}
                                  {checked && data?.checkedAt ? (
                                    <p className="text-[8.5px] opacity-75 truncate mt-0.5">
                                      {formatStamp(data.checkedAt)}
                                    </p>
                                  ) : null}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
