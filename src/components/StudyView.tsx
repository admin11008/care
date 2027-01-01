import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import type { Member, StudyEntry } from '../types/care';
import { createStudyEntry, deleteStudyEntry } from '../services/careService';
import { formatMonthTitle } from '../utils/calendar';
import { getMemberHierarchyFields } from '../utils/scope';
import { stripPrefixNum } from '../utils/ordering';
import { emitOpenMemberProfile } from '../utils/careEvents';
import { findStudySubject } from '../utils/studySubjects';
import { filterMembersByScope, type ScopeSelection } from './ScopeTabsBar';
import { MemberSearchPicker } from './MemberSearchPicker';
import { StudySubjectPicker } from './StudyAndVisitModals';
import {
  AlertCircle,
  BookOpen,
  Calendar,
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
  const [rangeMode, setRangeMode] = useState<'month' | 'all'>('month');
  const [studies, setStudies] = useState<StudyEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [academyFilter, setAcademyFilter] = useState<'all' | 'elohim' | 'preachingAcademy'>('all');
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);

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
    let elohim = 0;
    let pa = 0;
    let fromTarget = 0;
    const unique = new Set<string>();
    scopedStudies.forEach((s) => {
      if (s.academy === 'elohim') elohim += 1;
      else pa += 1;
      if (s.source === 'target') fromTarget += 1;
      unique.add(s.memberId);
    });
    return { total: scopedStudies.length, elohim, pa, fromTarget, unique: unique.size };
  }, [scopedStudies]);

  const filtered = useMemo(() => {
    let list = scopedStudies;
    if (academyFilter !== 'all') {
      list = list.filter((s) => s.academy === academyFilter);
    }
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((s) => {
        const hay =
          `${s.memberName} ${s.preacherName || ''} ${s.subjectLabel} ${s.sectionLabel || ''} ${s.note || ''} ${s.date}`.toLowerCase();
        return hay.includes(q);
      });
    }
    return list;
  }, [scopedStudies, academyFilter, search]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!careUser || !selMember) {
      setErrorMsg('Please select a Member.');
      return;
    }
    const subj = findStudySubject(selSubjectKey);
    if (!subj) {
      setErrorMsg('Please select a Subject from Elohim or Preaching Academy.');
      return;
    }
    setErrorMsg(null);
    setSaving(true);
    try {
      await createStudyEntry(
        {
          member: selMember,
          academy: subj.academy,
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
                All Elohim &amp; Preaching Academy subjects · Connected live with Target Study tasks
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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
          <div className="px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] border-l-indigo-700 text-[11px] font-black text-indigo-950 tabular-nums">
            Elohim: <span className="text-indigo-700">{stats.elohim}</span>
          </div>
          <div className="px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] border-l-teal-600 text-[11px] font-black text-indigo-950 tabular-nums">
            P. Academy: <span className="text-teal-700">{stats.pa}</span>
          </div>
          <div className="px-2.5 py-1 rounded-xl bg-white border border-purple-200 border-l-[3px] border-l-emerald-600 text-[11px] font-black text-indigo-950 tabular-nums">
            Members: <span className="text-emerald-700">{stats.unique}</span>
          </div>
          <div className="px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-300 border-l-[3px] border-l-amber-500 text-[11px] font-black text-amber-950 tabular-nums inline-flex items-center gap-1">
            <Target className="w-3 h-3 text-amber-600" />
            From Target: {stats.fromTarget}
          </div>
        </div>

        {/* Search & Academy Filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search member, preacher, subject, date..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
            />
          </div>
          <div className="flex items-center gap-1">
            {(
              [
                ['all', 'All'],
                ['elohim', 'Elohim Academy'],
                ['preachingAcademy', 'Preaching Academy'],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setAcademyFilter(id)}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold cursor-pointer ${
                  academyFilter === id
                    ? 'bg-indigo-950 border-amber-400 text-amber-200'
                    : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      </div>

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
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-purple-300 text-xs font-bold outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div>
            <label className="text-[10px] font-extrabold uppercase text-violet-800 block mb-1">
              Select Subject (All Elohim &amp; Preaching Academy Subjects) *
            </label>
            <StudySubjectPicker
              value={selSubjectKey}
              onSelect={(s) => setSelSubjectKey(s.subjectKey)}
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
                            : 'bg-teal-100 border-teal-300 text-teal-900'
                        }`}
                      >
                        {s.academy === 'elohim' ? 'Elohim' : 'P.Acad'} · {s.sectionLabel || s.subjectKey}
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
