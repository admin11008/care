import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CareUser, HierarchyState, Member, StudyEntry } from '../types/care';
import { createStudyEntry, deleteStudyEntry } from '../services/careService';
import { useStudyCatalog, type StudySubjectOption } from '../utils/studySubjects';
import { formatLifeNumber } from '../utils/lifeNumber';
import { MemberAvatar } from './MemberAvatar';
import { MemberHierarchyBadges } from './MemberHierarchyBadges';
import { MemberSearchPicker } from './MemberSearchPicker';
import { RoyalDatePicker } from './RoyalDatePicker';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  GraduationCap,
  Plus,
  Search,
  Target,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';

interface MemberStudyChecklistModalProps {
  open: boolean;
  member: Member;
  memberStudies: StudyEntry[]; // All-time studies for this member
  monthKey: string;
  initialCategory?: string; // 'all' | categoryId
  initialSection?: string; // '' | sectionLabel
  initialSubjectKey?: string; // Optional auto-open inline record form for this subject
  fullHierarchy: HierarchyState;
  careUser: CareUser | null;
  onClose: () => void;
}

export const MemberStudyChecklistModal: React.FC<MemberStudyChecklistModalProps> = ({
  open,
  member,
  memberStudies,
  monthKey,
  initialCategory = 'all',
  initialSection = '',
  initialSubjectKey = '',
  fullHierarchy,
  careUser,
  onClose,
}) => {
  const { categories, subjects, countsByCategory, totalCount } = useStudyCatalog(open);
  const [catFilter, setCatFilter] = useState<string>(initialCategory);
  const [secFilter, setSecFilter] = useState<string>(initialSection);
  const [statusFilter, setStatusFilter] = useState<'all' | 'done' | 'pending'>('all');
  const [query, setQuery] = useState('');

  // Inline quick-record / history state
  const [activeSubjectKey, setActiveSubjectKey] = useState<string>(initialSubjectKey);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [preacher, setPreacher] = useState<Member | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Map subjectKey -> StudyEntry[] sorted newest first
  const entriesBySubject = useMemo(() => {
    const map = new Map<string, StudyEntry[]>();
    memberStudies.forEach((s) => {
      const arr = map.get(s.subjectKey) || [];
      arr.push(s);
      map.set(s.subjectKey, arr);
    });
    map.forEach((arr) =>
      arr.sort((a, b) => {
        if (b.date !== a.date) return b.date.localeCompare(a.date);
        return (b.createdAt || 0) - (a.createdAt || 0);
      })
    );
    return map;
  }, [memberStudies]);

  const completedSubjectKeys = useMemo(
    () => new Set(entriesBySubject.keys()),
    [entriesBySubject]
  );

  const overallDone = useMemo(() => {
    let count = 0;
    subjects.forEach((s) => {
      if (completedSubjectKeys.has(s.subjectKey)) count += 1;
    });
    return count;
  }, [subjects, completedSubjectKeys]);

  const overallPct = totalCount > 0 ? Math.round((overallDone / totalCount) * 100) : 0;

  const thisMonthCount = useMemo(
    () => memberStudies.filter((s) => s.monthKey === monthKey).length,
    [memberStudies, monthKey]
  );

  const categoryProgress = useMemo(() => {
    return categories.map((c) => {
      const total = countsByCategory[c.id] || 0;
      let done = 0;
      subjects.forEach((s) => {
        if (s.academy === c.id && completedSubjectKeys.has(s.subjectKey)) done += 1;
      });
      return {
        ...c,
        done,
        total,
        pct: total > 0 ? Math.round((done / total) * 100) : 0,
      };
    });
  }, [categories, countsByCategory, subjects, completedSubjectKeys]);

  const availableSections = useMemo(() => {
    const seen = new Map<string, { label: string; categoryId: string; done: number; total: number }>();
    subjects.forEach((s) => {
      if (catFilter !== 'all' && s.academy !== catFilter) return;
      const key = `${s.academy}__${s.sectionLabel}`;
      let rec = seen.get(key);
      if (!rec) {
        rec = { label: s.sectionLabel, categoryId: s.academy, done: 0, total: 0 };
        seen.set(key, rec);
      }
      rec.total += 1;
      if (completedSubjectKeys.has(s.subjectKey)) rec.done += 1;
    });
    return Array.from(seen.values());
  }, [subjects, catFilter, completedSubjectKeys]);

  const groupedSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<
      string,
      {
        key: string;
        academy: string;
        academyLabel: string;
        sectionLabel: string;
        done: number;
        total: number;
        items: StudySubjectOption[];
      }
    >();

    subjects.forEach((s) => {
      if (catFilter !== 'all' && s.academy !== catFilter) return;
      if (secFilter && s.sectionLabel !== secFilter) return;
      const isDone = completedSubjectKeys.has(s.subjectKey);
      if (statusFilter === 'done' && !isDone) return;
      if (statusFilter === 'pending' && isDone) return;
      if (q && !s.searchText.includes(q)) return;

      const gKey = `${s.academy}__${s.sectionLabel}`;
      let grp = map.get(gKey);
      if (!grp) {
        grp = {
          key: gKey,
          academy: s.academy,
          academyLabel: s.academyLabel,
          sectionLabel: s.sectionLabel,
          done: 0,
          total: 0,
          items: [],
        };
        map.set(gKey, grp);
      }
      grp.total += 1;
      if (isDone) grp.done += 1;
      grp.items.push(s);
    });

    return Array.from(map.values());
  }, [subjects, catFilter, secFilter, statusFilter, query, completedSubjectKeys]);

  if (!open) return null;

  const handleRecordStudy = async (subj: StudySubjectOption) => {
    if (!careUser) return;
    setError(null);
    setSaving(true);
    try {
      await createStudyEntry(
        {
          member,
          academy: subj.academy,
          academyLabel: subj.academyLabel,
          sectionLabel: subj.sectionLabel,
          subjectKey: subj.subjectKey,
          subjectLabel: subj.subjectLabel,
          date,
          preacherId: preacher?.id || '',
          preacherName: preacher?.name || '',
          note,
          source: 'study',
        },
        careUser
      );
      setNote('');
      setPreacher(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save study entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    try {
      await deleteStudyEntry(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete study entry.');
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10150] bg-indigo-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden flex flex-col animate-pop">
        {/* Royal Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-teal-900 border-b-2 border-amber-400 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <MemberAvatar name={member.name} photo={member.photo} size="md" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 style={{ color: '#FFFFFF' }} className="text-sm sm:text-base font-black truncate">
                  {member.name}
                </h3>
                {member.lifeNumber && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/60 text-amber-200 text-[10px] font-black">
                    {formatLifeNumber(member.lifeNumber, careUser, member.id)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] font-bold text-amber-100/90">
                <GraduationCap className="w-3 h-3 text-amber-300" />
                <span>
                  Study Checklist: <strong className="text-white">{overallDone} / {totalCount}</strong> ({overallPct}%)
                </span>
                <span>·</span>
                <span>Sessions: <strong className="text-white">{memberStudies.length}</strong></span>
                <span>·</span>
                <span>This Month: <strong className="text-amber-300">{thisMonthCount}</strong></span>
              </div>
              <MemberHierarchyBadges member={member} hierarchy={fullHierarchy} compact alwaysShow />
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Overall & Per-Category Progress Strip */}
        <div className="px-4 py-2.5 bg-purple-50/80 border-b border-purple-200 space-y-2 shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex-1 h-2.5 rounded-full bg-purple-200/80 overflow-hidden border border-purple-300/60">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-700 via-violet-600 to-emerald-500 transition-all duration-300"
                style={{ width: `${overallPct}%` }}
              />
            </div>
            <span className="text-xs font-black text-indigo-950 tabular-nums shrink-0">
              {overallDone}/{totalCount} ({overallPct}%)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setCatFilter('all');
                setSecFilter('');
              }}
              className={`px-2.5 py-1 rounded-xl border text-[10px] font-black cursor-pointer inline-flex items-center gap-1.5 ${
                catFilter === 'all'
                  ? 'bg-indigo-950 border-amber-400 text-amber-200'
                  : 'bg-white border-purple-200 text-indigo-950 hover:border-amber-400'
              }`}
            >
              <span>All Subjects</span>
              <span className="tabular-nums opacity-90">
                {overallDone}/{totalCount} ({overallPct}%)
              </span>
            </button>

            {categoryProgress.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setCatFilter(c.id);
                  setSecFilter('');
                }}
                className={`px-2.5 py-1 rounded-xl border text-[10px] font-black cursor-pointer inline-flex items-center gap-1.5 ${
                  catFilter === c.id
                    ? 'bg-indigo-950 border-amber-400 text-amber-200'
                    : 'bg-white border-purple-200 text-indigo-950 hover:border-amber-400'
                }`}
              >
                <span>{c.label}</span>
                <span
                  className={`px-1 rounded tabular-nums ${
                    catFilter === c.id
                      ? 'bg-amber-400/20 text-amber-200'
                      : c.pct === 100
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-purple-100 text-indigo-900'
                  }`}
                >
                  {c.done}/{c.total} ({c.pct}%)
                </span>
              </button>
            ))}
          </div>

          {/* Search + Status + Section Chips */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search subject, level, book..."
                className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="inline-flex p-0.5 rounded-xl bg-white border border-purple-200">
              {(
                [
                  ['all', 'All'],
                  ['done', `Done (${overallDone})`],
                  ['pending', `Pending (${Math.max(0, totalCount - overallDone)})`],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStatusFilter(id)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer ${
                    statusFilter === id ? 'bg-indigo-950 text-amber-200' : 'text-slate-600'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>

          {availableSections.length > 1 && (
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setSecFilter('')}
                className={`px-2 py-0.5 rounded-lg border text-[10px] font-black cursor-pointer ${
                  !secFilter
                    ? 'bg-amber-400 border-amber-500 text-indigo-950'
                    : 'bg-white border-purple-200 text-slate-600 hover:border-amber-400'
                }`}
              >
                All Sections
              </button>
              {availableSections.map((sec) => (
                <button
                  key={`${sec.categoryId}_${sec.label}`}
                  type="button"
                  onClick={() => setSecFilter(secFilter === sec.label ? '' : sec.label)}
                  className={`px-2 py-0.5 rounded-lg border text-[10px] font-black cursor-pointer tabular-nums ${
                    secFilter === sec.label
                      ? 'bg-amber-400 border-amber-500 text-indigo-950'
                      : sec.done === sec.total && sec.total > 0
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                      : sec.done > 0
                      ? 'bg-indigo-50 border-indigo-300 text-indigo-900'
                      : 'bg-white border-purple-200 text-slate-600'
                  }`}
                >
                  {sec.label} ({sec.done}/{sec.total})
                </button>
              ))}
            </div>
          )}
        </div>

        {error && (
          <div className="mx-4 mt-2 px-3 py-2 rounded-xl bg-rose-50 border border-rose-300 text-xs font-bold text-rose-700 shrink-0">
            {error}
          </div>
        )}

        {/* Subject Checklist Body */}
        <div className="flex-1 overflow-y-auto care-scroll p-3 space-y-3">
          {groupedSections.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <BookOpen className="w-6 h-6 text-slate-300 mx-auto" />
              <p className="text-xs font-black text-slate-500">No subjects match this filter.</p>
            </div>
          ) : (
            groupedSections.map((grp) => {
              const secPct = grp.total > 0 ? Math.round((grp.done / grp.total) * 100) : 0;
              return (
                <div
                  key={grp.key}
                  className="rounded-2xl border border-purple-200 overflow-hidden bg-white"
                >
                  <div className="px-3 py-1.5 bg-gradient-to-r from-indigo-950 via-purple-950 to-indigo-900 border-b border-amber-400/60 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-amber-200 truncate">
                      {grp.academyLabel} · {grp.sectionLabel}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="w-20 h-1.5 rounded-full bg-white/20 overflow-hidden hidden sm:block">
                        <div
                          className="h-full rounded-full bg-emerald-400"
                          style={{ width: `${secPct}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-black text-white tabular-nums">
                        {grp.done}/{grp.total} ({secPct}%)
                      </span>
                    </div>
                  </div>

                  <div className="divide-y divide-purple-50">
                    {grp.items.map((subj) => {
                      const entries = entriesBySubject.get(subj.subjectKey) || [];
                      const isDone = entries.length > 0;
                      const latest = entries[0];
                      const isExpanded = activeSubjectKey === subj.subjectKey;

                      return (
                        <div
                          key={subj.subjectKey}
                          className={isDone ? 'bg-emerald-50/35' : 'bg-white'}
                        >
                          <div className="px-3 py-2 flex items-center gap-2 hover:bg-amber-50/50 transition-colors">
                            <button
                              type="button"
                              onClick={() =>
                                setActiveSubjectKey(isExpanded ? '' : subj.subjectKey)
                              }
                              className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              {isDone ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              ) : (
                                <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                              )}
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-black border shrink-0 ${
                                  subj.academy === 'elohim'
                                    ? 'bg-indigo-100 border-indigo-300 text-indigo-900'
                                    : subj.academy === 'preachingAcademy'
                                    ? 'bg-teal-100 border-teal-300 text-teal-900'
                                    : 'bg-amber-100 border-amber-400 text-amber-950'
                                }`}
                              >
                                {subj.sectionId}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] sm:text-xs font-extrabold text-indigo-950 truncate">
                                  {subj.subjectLabel}
                                </p>
                                {latest && (
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-bold text-slate-500 mt-0.5">
                                    <span className="inline-flex items-center gap-0.5 text-emerald-800 tabular-nums">
                                      <Calendar className="w-2.5 h-2.5" />
                                      {latest.date}
                                    </span>
                                    {latest.preacherName && (
                                      <span className="inline-flex items-center gap-0.5 text-teal-800">
                                        <UserCheck className="w-2.5 h-2.5" />
                                        {latest.preacherName}
                                      </span>
                                    )}
                                    {latest.source === 'target' && (
                                      <span className="inline-flex items-center gap-0.5 text-violet-700">
                                        <Target className="w-2.5 h-2.5" />
                                        Target
                                      </span>
                                    )}
                                    {entries.length > 1 && (
                                      <span className="px-1 rounded bg-emerald-100 text-emerald-900 text-[9px] font-black">
                                        ×{entries.length}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setActiveSubjectKey(isExpanded ? '' : subj.subjectKey)
                              }
                              className={`px-2 py-1 rounded-lg border text-[10px] font-black inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                                isDone
                                  ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                                  : 'bg-purple-50 hover:bg-amber-50 border-purple-200 hover:border-amber-400 text-indigo-900'
                              }`}
                            >
                              {isDone ? (
                                <>
                                  {entries.length} {entries.length === 1 ? 'log' : 'logs'}
                                  {isExpanded ? (
                                    <ChevronDown className="w-3 h-3" />
                                  ) : (
                                    <ChevronRight className="w-3 h-3" />
                                  )}
                                </>
                              ) : (
                                <>
                                  <Plus className="w-3 h-3" />
                                  Study
                                </>
                              )}
                            </button>
                          </div>

                          {/* Expanded Subject History & Quick Record Form */}
                          {isExpanded && (
                            <div className="px-3 pb-3 pt-1.5 bg-purple-50/60 border-t border-purple-100 space-y-2.5">
                              {entries.length > 0 && (
                                <div className="space-y-1">
                                  <p className="text-[9px] font-black uppercase text-emerald-900">
                                    Recorded History ({entries.length})
                                  </p>
                                  {entries.map((ent) => (
                                    <div
                                      key={ent.id}
                                      className="px-2.5 py-1.5 rounded-xl bg-white border border-emerald-200 flex items-start justify-between gap-2 text-[11px]"
                                    >
                                      <div className="space-y-0.5 min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="font-black text-amber-950 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded text-[10px] tabular-nums">
                                            {ent.date}
                                          </span>
                                          {ent.preacherName && (
                                            <span className="font-bold text-teal-800 inline-flex items-center gap-0.5">
                                              <UserCheck className="w-3 h-3" />
                                              {ent.preacherName}
                                            </span>
                                          )}
                                          {ent.source === 'target' && (
                                            <span className="px-1 py-0.5 rounded bg-violet-100 text-violet-900 text-[9px] font-black">
                                              Target
                                            </span>
                                          )}
                                        </div>
                                        {ent.note && (
                                          <p className="text-[11px] font-semibold text-slate-600">
                                            {ent.note}
                                          </p>
                                        )}
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteEntry(ent.id)}
                                        className="p-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer shrink-0"
                                        title="Delete this record"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {careUser && (
                                <div className="p-2.5 rounded-xl bg-white border border-amber-300 space-y-2">
                                  <p className="text-[10px] font-black uppercase text-indigo-900">
                                    {isDone ? '+ Record Another Session' : '+ Mark Subject Studied'}
                                  </p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <div>
                                      <label className="text-[9px] font-extrabold uppercase text-slate-500 block mb-0.5">
                                        Date
                                      </label>
                                      <RoyalDatePicker
                                        size="xs"
                                        clearable={false}
                                        value={date}
                                        onChange={(iso) => iso && setDate(iso)}
                                        className="w-full"
                                      />
                                    </div>
                                    <div>
                                      <label className="text-[9px] font-extrabold uppercase text-teal-800 block mb-0.5">
                                        Preacher (Whole Zion)
                                      </label>
                                      <MemberSearchPicker
                                        value={preacher?.name || ''}
                                        onSelect={(m) => setPreacher(m)}
                                        members={fullHierarchy.members}
                                        hierarchy={fullHierarchy}
                                        placeholder="Search preacher..."
                                        tone="teal"
                                        compact={true}
                                      />
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap sm:flex-nowrap gap-2">
                                    <input
                                      type="text"
                                      value={note}
                                      onChange={(e) => setNote(e.target.value)}
                                      placeholder="Note (optional)..."
                                      className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg border border-purple-200 text-xs font-semibold outline-none focus:border-amber-500"
                                    />
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() => void handleRecordStudy(subj)}
                                      className="care-btn-primary px-4 py-1.5 rounded-lg text-xs font-extrabold text-white cursor-pointer disabled:opacity-50 shrink-0"
                                    >
                                      {saving ? 'Saving...' : 'Save Study'}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
