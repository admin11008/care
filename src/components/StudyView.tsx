import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import type { Member, StudyEntry } from '../types/care';
import {
  createCustomStudySubject,
  createStudyCategory,
  createStudyEntry,
  deleteCustomStudySubject,
  deleteStudyCategory,
  deleteStudyEntry,
} from '../services/careService';
import { formatMonthTitle } from '../utils/calendar';
import { getMemberHierarchyFields } from '../utils/scope';
import { stripPrefixNum } from '../utils/ordering';
import { emitOpenMemberProfile } from '../utils/careEvents';
import { useStudyCatalog } from '../utils/studySubjects';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { MemberSearchPicker } from './MemberSearchPicker';
import { StudySubjectPicker } from './StudyAndVisitModals';
import { RoyalDatePicker } from './RoyalDatePicker';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  FolderPlus,
  GraduationCap,
  Plus,
  Search,
  Target,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';

interface StudyViewProps {
  scope: ScopeSelection;
}

export const StudyView: React.FC<StudyViewProps> = ({ scope }) => {
  const { careUser, monthKey, scopedHierarchy, fullHierarchy } = useCare();
  const {
    categories,
    customCategories,
    customSubjects,
    countsByCategory,
    totalCount,
    findSubject,
    getCategoryLabel,
    getCategoryShortLabel,
  } = useStudyCatalog(true);

  const [rangeMode, setRangeMode] = useState<'month' | 'all'>('month');
  const [studies, setStudies] = useState<StudyEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [academyFilter, setAcademyFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showCatalogMgr, setShowCatalogMgr] = useState(false);

  // Catalog manager state
  const [newCatLabel, setNewCatLabel] = useState('');
  const [newCatShort, setNewCatShort] = useState('');
  const [newSubCatId, setNewSubCatId] = useState('elohim');
  const [newSubSection, setNewSubSection] = useState('');
  const [newSubLabel, setNewSubLabel] = useState('');
  const [catalogSaving, setCatalogSaving] = useState(false);

  // Add Form State
  const [selMember, setSelMember] = useState<Member | null>(null);
  const [selPreacher, setSelPreacher] = useState<Member | null>(null);
  const [selSubjectKey, setSelSubjectKey] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const scopedMembers = useMemo(
    () => filterMembersByScope(scopedHierarchy.members, scope),
    [scopedHierarchy.members, scope]
  );

  const scopedMemberIds = useMemo(
    () => new Set(scopedMembers.map((m) => m.id)),
    [scopedMembers]
  );

  const memberById = useMemo(() => {
    const map = new Map<string, Member>();
    fullHierarchy.members.forEach((m) => map.set(m.id, m));
    return map;
  }, [fullHierarchy.members]);

  useEffect(() => {
    if (!careUser || careUser.status === 'inactive') return;
    setLoading(true);
    const q =
      rangeMode === 'month'
        ? query(collection(db, 'studies'), where('monthKey', '==', monthKey))
        : query(collection(db, 'studies'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<StudyEntry, 'id'>), id: d.id }))
          .sort((a, b) => {
            if (b.date !== a.date) return b.date.localeCompare(a.date);
            return (b.createdAt || 0) - (a.createdAt || 0);
          });
        setStudies(list);
        setLoading(false);
      },
      (err) => {
        setErrorMsg(err.message || 'Could not load studies.');
        setLoading(false);
      }
    );
    return () => unsub();
  }, [careUser, monthKey, rangeMode]);

  const scopedStudies = useMemo(() => {
    return studies.filter((s) => scopedMemberIds.has(s.memberId));
  }, [studies, scopedMemberIds]);

  const stats = useMemo(() => {
    const byCat: Record<string, number> = {};
    let fromTarget = 0;
    const unique = new Set<string>();
    scopedStudies.forEach((s) => {
      byCat[s.academy] = (byCat[s.academy] || 0) + 1;
      if (s.source === 'target') fromTarget += 1;
      unique.add(s.memberId);
    });
    return { total: scopedStudies.length, byCat, fromTarget, unique: unique.size };
  }, [scopedStudies]);

  const effectiveFilter =
    academyFilter === 'all' ||
    categories.some((c) => c.id === academyFilter) ||
    Boolean(stats.byCat[academyFilter])
      ? academyFilter
      : 'all';

  const filtered = useMemo(() => {
    let list = scopedStudies;
    if (effectiveFilter !== 'all') {
      list = list.filter((s) => s.academy === effectiveFilter);
    }
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((s) => {
        const catLabel = getCategoryLabel(s.academy, s.academyLabel);
        const hay =
          `${s.memberName} ${s.preacherName || ''} ${catLabel} ${s.subjectLabel} ${s.sectionLabel || ''} ${s.note || ''} ${s.date}`.toLowerCase();
        return hay.includes(q);
      });
    }
    return list;
  }, [scopedStudies, effectiveFilter, search, getCategoryLabel]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!careUser || !selMember) {
      setErrorMsg('Please select a Member.');
      return;
    }
    const subj = findSubject(selSubjectKey);
    if (!subj) {
      setErrorMsg('Please select a Subject.');
      return;
    }
    setErrorMsg(null);
    setSaving(true);
    try {
      await createStudyEntry(
        {
          member: selMember,
          academy: subj.academy,
          academyLabel: subj.academyLabel,
          sectionLabel: subj.sectionLabel,
          subjectKey: subj.subjectKey,
          subjectLabel: subj.subjectLabel,
          date,
          preacherId: selPreacher?.id || '',
          preacherName: selPreacher?.name || '',
          note,
          source: 'study',
        },
        careUser
      );
      setSelMember(null);
      setSelPreacher(null);
      setSelSubjectKey('');
      setNote('');
      setShowAdd(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save Study entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!careUser || !newCatLabel.trim()) return;
    setErrorMsg(null);
    setCatalogSaving(true);
    try {
      const id = await createStudyCategory(
        { label: newCatLabel, shortLabel: newCatShort },
        careUser
      );
      setNewSubCatId(id);
      setNewCatLabel('');
      setNewCatShort('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add category.');
    } finally {
      setCatalogSaving(false);
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!careUser || !newSubLabel.trim()) return;
    setErrorMsg(null);
    setCatalogSaving(true);
    try {
      const cat = categories.find((c) => c.id === newSubCatId);
      await createCustomStudySubject(
        {
          categoryId: newSubCatId,
          categoryLabel: cat?.label,
          sectionLabel: newSubSection.trim() || 'Custom',
          subjectLabel: newSubLabel,
        },
        careUser
      );
      setNewSubLabel('');
      setNewSubSection('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not add subject.');
    } finally {
      setCatalogSaving(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      await deleteStudyCategory(id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete category.');
    }
  };

  const handleDeleteCustomSubject = async (id: string) => {
    try {
      await deleteCustomStudySubject(id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete subject.');
    }
  };

  const handleDelete = async (s: StudyEntry) => {
    try {
      await deleteStudyEntry(s.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete Study entry.');
    }
  };

  return (
    <div className="space-y-3">
      {/* Header & KPI Strip */}
      <div className="care-card rounded-3xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-950 via-purple-800 to-teal-700 border border-amber-300 text-white flex items-center justify-center shadow-sm shrink-0">
              <GraduationCap className="w-5 h-5 text-amber-200" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-indigo-950 leading-tight">
                Study Tracker · {rangeMode === 'month' ? formatMonthTitle(monthKey) : 'All Time'}
              </h2>
              <p className="text-[11px] font-bold text-slate-600">
                {totalCount} subjects across {categories.length} categories · Auto-synced with Target Study tasks
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex p-0.5 rounded-xl bg-purple-50 border border-purple-200">
              <button
                type="button"
                onClick={() => setRangeMode('month')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black cursor-pointer ${
                  rangeMode === 'month' ? 'bg-indigo-950 text-amber-200' : 'text-slate-600'
                }`}
              >
                This Month
              </button>
              <button
                type="button"
                onClick={() => setRangeMode('all')}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-black cursor-pointer ${
                  rangeMode === 'all' ? 'bg-indigo-950 text-amber-200' : 'text-slate-600'
                }`}
              >
                All Time
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowCatalogMgr((v) => !v)}
              className={`px-3 py-2 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer ${
                showCatalogMgr
                  ? 'bg-indigo-950 border-amber-400 text-amber-200'
                  : 'bg-amber-50 hover:bg-amber-100 border-amber-400 text-amber-950'
              }`}
            >
              <FolderPlus className="w-4 h-4" />
              Categories &amp; Subjects
            </button>

            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="care-btn-primary px-3.5 py-2 rounded-xl text-xs font-extrabold text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-amber-300" />
              Add Study
            </button>
          </div>
        </div>

        {/* Compact KPI Mini Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] border-l-violet-600 text-[11px] font-black text-indigo-950 tabular-nums">
            Total: <span className="text-violet-700">{stats.total}</span>
          </div>
          {categories.map((cat) => (
            <div
              key={cat.id}
              className={`px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] text-[11px] font-black text-indigo-950 tabular-nums ${
                cat.id === 'elohim'
                  ? 'border-l-indigo-700'
                  : cat.id === 'preachingAcademy'
                  ? 'border-l-teal-600'
                  : 'border-l-amber-500'
              }`}
            >
              {cat.shortLabel || cat.label}:{' '}
              <span
                className={
                  cat.id === 'elohim'
                    ? 'text-indigo-700'
                    : cat.id === 'preachingAcademy'
                    ? 'text-teal-700'
                    : 'text-amber-700'
                }
              >
                {stats.byCat[cat.id] || 0}
              </span>
            </div>
          ))}
          <div className="px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] border-l-emerald-600 text-[11px] font-black text-indigo-950 tabular-nums">
            Members: <span className="text-emerald-700">{stats.unique}</span>
          </div>
          <div className="px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-300 border-l-[3px] border-l-amber-500 text-[11px] font-black text-amber-950 tabular-nums inline-flex items-center gap-1">
            <Target className="w-3 h-3 text-amber-600" />
            From Target: {stats.fromTarget}
          </div>
        </div>

        {/* Search & Dynamic Category Filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search member, preacher, category, subject, date..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setAcademyFilter('all')}
              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold cursor-pointer inline-flex items-center gap-1 ${
                effectiveFilter === 'all'
                  ? 'bg-indigo-950 border-amber-400 text-amber-200'
                  : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
              }`}
            >
              <span>All</span>
              <span className="text-[9px] opacity-80 tabular-nums">({totalCount})</span>
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setAcademyFilter(cat.id)}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold cursor-pointer inline-flex items-center gap-1 ${
                  effectiveFilter === cat.id
                    ? 'bg-indigo-950 border-amber-400 text-amber-200'
                    : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                }`}
              >
                <span>{cat.label}</span>
                <span className="text-[9px] opacity-80 tabular-nums">
                  ({countsByCategory[cat.id] || 0})
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Dynamic Categories & Subjects Manager Panel */}
      {showCatalogMgr && (
        <div className="care-card rounded-3xl p-4 border-2 border-amber-400 space-y-3 animate-pop">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-indigo-950 flex items-center gap-1.5">
                <FolderPlus className="w-4 h-4 text-amber-600" />
                Manage Study Categories &amp; Subjects
              </h3>
              <p className="text-[11px] font-bold text-slate-500">
                Any category or subject added here updates live across Study Input &amp; Target Study pickers.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCatalogMgr(false)}
              className="p-1 rounded-lg hover:bg-purple-50 text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Add Category Form */}
            <form
              onSubmit={handleAddCategory}
              className="p-3 rounded-2xl bg-purple-50/70 border border-purple-200 space-y-2"
            >
              <p className="text-[10px] font-black uppercase text-indigo-900">
                + Add New Study Category
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newCatLabel}
                  onChange={(e) => setNewCatLabel(e.target.value)}
                  placeholder="Category name (e.g. Foundation Course)"
                  className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
                />
                <input
                  type="text"
                  value={newCatShort}
                  onChange={(e) => setNewCatShort(e.target.value)}
                  placeholder="Short label"
                  className="w-28 px-2.5 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  disabled={catalogSaving || !newCatLabel.trim()}
                  className="care-btn-primary px-3.5 py-1.5 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
                >
                  Add
                </button>
              </div>
              {customCategories.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {customCategories.map((c) => (
                    <span
                      key={c.id}
                      className="px-2 py-0.5 rounded-lg bg-amber-100 border border-amber-400 text-amber-950 text-[10px] font-black inline-flex items-center gap-1"
                    >
                      {c.label} ({countsByCategory[c.id] || 0})
                      {(careUser?.role === 'admin' || c.createdBy === careUser?.uid) && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteCategory(c.id)}
                          className="text-rose-700 hover:text-rose-900 cursor-pointer"
                          title="Delete category"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </form>

            {/* Add Subject Form */}
            <form
              onSubmit={handleAddSubject}
              className="p-3 rounded-2xl bg-amber-50/70 border border-amber-300 space-y-2"
            >
              <p className="text-[10px] font-black uppercase text-amber-950">
                + Add New Subject to Any Category
              </p>
              <div className="flex flex-wrap gap-2">
                <select
                  value={newSubCatId}
                  onChange={(e) => setNewSubCatId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-bold outline-none focus:border-amber-500"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newSubSection}
                  onChange={(e) => setNewSubSection(e.target.value)}
                  placeholder="Section / Level / Book"
                  className="flex-1 min-w-[130px] px-2.5 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-bold outline-none focus:border-amber-500"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSubLabel}
                  onChange={(e) => setNewSubLabel(e.target.value)}
                  placeholder="Subject title..."
                  className="flex-1 px-2.5 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-bold outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  disabled={catalogSaving || !newSubLabel.trim()}
                  className="care-btn-primary px-3.5 py-1.5 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
                >
                  Add
                </button>
              </div>
            </form>
          </div>

          {customSubjects.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[10px] font-black uppercase text-slate-600">
                Custom Subjects ({customSubjects.length})
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto care-scroll">
                {customSubjects.map((sub) => (
                  <span
                    key={sub.id}
                    className="px-2 py-1 rounded-lg bg-white border border-purple-200 text-[10px] font-bold text-indigo-950 inline-flex items-center gap-1.5"
                  >
                    <span className="px-1 rounded bg-amber-100 text-amber-950 font-black">
                      {getCategoryShortLabel(sub.categoryId, sub.categoryLabel)} · {sub.sectionLabel}
                    </span>
                    <span className="truncate max-w-[200px]">{sub.subjectLabel}</span>
                    {(careUser?.role === 'admin' || sub.createdBy === careUser?.uid) && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteCustomSubject(sub.id)}
                        className="text-rose-600 hover:text-rose-800 cursor-pointer"
                        title="Delete subject"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl bg-rose-50 border border-rose-400 px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Add Study Form */}
      {showAdd && (
        <form
          onSubmit={handleSave}
          className="care-card rounded-3xl p-4 border-2 border-amber-400 space-y-3 animate-pop"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-black text-indigo-950 flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-violet-700" />
              Record New Study
            </h3>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="p-1 rounded-lg hover:bg-purple-50 text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[10px] font-extrabold uppercase text-indigo-900 block mb-1">
                Member *
              </label>
              <MemberSearchPicker
                value={selMember?.name || ''}
                onSelect={(m) => setSelMember(m)}
                members={scopedMembers}
                hierarchy={fullHierarchy}
                placeholder="Search member..."
                tone="violet"
                compact={false}
              />
            </div>

            <div>
              <label className="text-[10px] font-extrabold uppercase text-teal-800 block mb-1">
                Preacher (Whole Zion)
              </label>
              <MemberSearchPicker
                value={selPreacher?.name || ''}
                onSelect={(m) => setSelPreacher(m)}
                members={fullHierarchy.members}
                hierarchy={fullHierarchy}
                placeholder="Search preacher from whole Zion..."
                tone="teal"
                compact={false}
              />
            </div>

            <div>
              <label className="text-[10px] font-extrabold uppercase text-amber-800 block mb-1">
                Date *
              </label>
              <RoyalDatePicker
                size="md"
                clearable={false}
                value={date}
                onChange={(iso) => iso && setDate(iso)}
                className="w-full"
              />
            </div>
          </div>

          <div>
            <label className="text-[10px] font-extrabold uppercase text-violet-800 block mb-1">
              Select Subject (All {totalCount} Subjects across {categories.length} Categories) *
            </label>
            <StudySubjectPicker
              value={selSubjectKey}
              onSelect={(s) => setSelSubjectKey(s.subjectKey)}
              careUser={careUser}
            />
          </div>

          <div>
            <label className="text-[10px] font-extrabold uppercase text-slate-600 block mb-1">
              Note (Optional)
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Study remarks or next step..."
              className="w-full px-3 py-2 rounded-xl bg-white border border-purple-200 text-xs font-semibold outline-none focus:border-amber-500 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2 rounded-xl border border-purple-200 text-xs font-extrabold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !selMember || !selSubjectKey}
              className="care-btn-primary px-5 py-2 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Study'}
            </button>
          </div>
        </form>
      )}

      {/* Study Records List */}
      <div className="care-card rounded-3xl overflow-hidden">
        <div className="px-4 py-2.5 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400/70 flex items-center justify-between">
          <span style={{ color: '#FFFFFF' }} className="text-xs sm:text-sm font-black">
            Study Records ({filtered.length})
          </span>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs font-bold text-slate-500">
            Loading studies...
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center space-y-1">
            <p className="text-sm font-black text-slate-600">No study records yet</p>
            <p className="text-xs font-semibold text-slate-400">
              Click <strong>Add Study</strong> above, or check a <strong>Study</strong> task inside
              any <strong>Target</strong> card!
            </p>
          </div>
        ) : (
          <div className="divide-y divide-purple-100">
            {filtered.map((s) => {
              const member = memberById.get(s.memberId);
              const preacher = s.preacherId ? memberById.get(s.preacherId) : undefined;
              const f = member ? getMemberHierarchyFields(member, fullHierarchy) : null;
              return (
                <div
                  key={s.id}
                  className="px-4 py-3 flex flex-wrap sm:flex-nowrap items-start justify-between gap-2.5 hover:bg-amber-50/40"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-400 text-amber-950 text-[10px] font-black inline-flex items-center gap-1 tabular-nums">
                        <Calendar className="w-2.5 h-2.5" />
                        {s.date}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-black border ${
                          s.academy === 'elohim'
                            ? 'bg-indigo-100 border-indigo-300 text-indigo-900'
                            : s.academy === 'preachingAcademy'
                            ? 'bg-teal-100 border-teal-300 text-teal-900'
                            : 'bg-amber-100 border-amber-400 text-amber-950'
                        }`}
                      >
                        {getCategoryShortLabel(s.academy, s.academyLabel)} ·{' '}
                        {s.sectionLabel || s.subjectKey}
                      </span>
                      {s.source === 'target' && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-100 border border-violet-300 text-violet-900 text-[9px] font-black inline-flex items-center gap-0.5">
                          <Target className="w-2.5 h-2.5" />
                          Target
                        </span>
                      )}
                    </div>

                    <p className="text-xs sm:text-sm font-black text-indigo-950">
                      {s.subjectLabel}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-bold text-slate-600">
                      <span>
                        Member:{' '}
                        {member ? (
                          <button
                            type="button"
                            onClick={() => emitOpenMemberProfile(member)}
                            className="text-indigo-950 hover:text-violet-700 hover:underline font-black cursor-pointer"
                          >
                            {s.memberName}
                          </button>
                        ) : (
                          <strong className="text-indigo-950">{s.memberName}</strong>
                        )}
                        {f && (
                          <span className="text-[10px] text-slate-400 ml-1">
                            ({f.area} · {f.age} · G{stripPrefixNum(f.group)} · U{stripPrefixNum(f.unit)})
                          </span>
                        )}
                      </span>

                      {s.preacherName && (
                        <span className="inline-flex items-center gap-1 text-teal-800">
                          <UserCheck className="w-3 h-3" />
                          Preacher:{' '}
                          {preacher ? (
                            <button
                              type="button"
                              onClick={() => emitOpenMemberProfile(preacher)}
                              className="hover:underline font-black cursor-pointer"
                            >
                              {s.preacherName}
                            </button>
                          ) : (
                            <strong>{s.preacherName}</strong>
                          )}
                        </span>
                      )}
                    </div>

                    {s.note && (
                      <p className="text-[11px] font-semibold text-slate-600 bg-amber-50/60 border border-amber-200/80 rounded-lg px-2 py-1 mt-1">
                        {s.note}
                      </p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleDelete(s)}
                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 cursor-pointer shrink-0"
                    title="Delete study entry"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
