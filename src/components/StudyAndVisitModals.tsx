import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  CareUser,
  HierarchyState,
  Member,
  MemberMonthRecord,
  TargetPeriod,
  TargetTaskItem,
  VisitWeekEntry,
} from '../types/care';
import { createStudyEntry, saveVisitWeek } from '../services/careService';
import {
  formatIsoDate,
  getDaysInMonth,
  getMonthWeeks,
  parseMonthKey,
} from '../utils/calendar';
import {
  ALL_STUDY_SUBJECTS,
  findStudySubject,
  type StudySubjectOption,
} from '../utils/studySubjects';
import { MemberSearchPicker } from './MemberSearchPicker';
import { TargetPeriodSelector } from './TargetPeriodControls';
import {
  BookOpen,
  Calendar,
  Check,
  CheckSquare,
  GraduationCap,
  HeartHandshake,
  Home,
  ListChecks,
  Plus,
  Search,
  Square,
  Target,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';

function resolveWeekKeyForDate(monthKey: string, dateStr?: string, fallbackWeekKey?: string): string {
  const weeks = getMonthWeeks(monthKey);
  if (dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) && dateStr.startsWith(monthKey)) {
    const day = Number(dateStr.slice(8, 10));
    const maxDay = getDaysInMonth(monthKey);
    const { year, monthIndex } = parseMonthKey(monthKey);
    for (const wk of weeks) {
      const m = wk.rangeLabel.match(/(\d+)[–-](\d+)/);
      if (!m) continue;
      const start = Math.max(1, Number(m[1]));
      const end = Math.min(maxDay, Number(m[2]));
      const isoStart = formatIsoDate(year, monthIndex, start);
      const isoEnd = formatIsoDate(year, monthIndex, end);
      if (dateStr >= isoStart && dateStr <= isoEnd) return wk.weekKey;
      if (day >= start && day <= end) return wk.weekKey;
    }
  }
  if (fallbackWeekKey && weeks.some((w) => w.weekKey === fallbackWeekKey)) return fallbackWeekKey;
  return weeks[0]?.weekKey || 'W1';
}

/* ================================================================
   1. Searchable Combined Subject Picker (Elohim + Preaching Academy)
   ================================================================ */
export const StudySubjectPicker: React.FC<{
  value: string;
  onSelect: (subject: StudySubjectOption) => void;
  placeholder?: string;
}> = ({ value, onSelect, placeholder = 'Search subject (Elohim / Preaching)...' }) => {
  const [open, setOpen] = useState(false);
  const [academyFilter, setAcademyFilter] = useState<'all' | 'elohim' | 'preachingAcademy'>('all');
  const [query, setQuery] = useState('');

  const selected = findStudySubject(value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_STUDY_SUBJECTS.filter((s) => {
      if (academyFilter !== 'all' && s.academy !== academyFilter) return false;
      if (q && !s.searchText.includes(q)) return false;
      return true;
    }).slice(0, 80);
  }, [academyFilter, query]);

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-3 py-2 rounded-xl bg-white border border-purple-300 hover:border-amber-500 text-left flex items-center justify-between gap-2 text-xs font-bold cursor-pointer"
      >
        <span className="truncate flex items-center gap-1.5 min-w-0">
          {selected ? (
            <>
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-black shrink-0 ${
                  selected.academy === 'elohim'
                    ? 'bg-indigo-100 text-indigo-900'
                    : 'bg-teal-100 text-teal-900'
                }`}
              >
                {selected.sectionId}
              </span>
              <span className="truncate text-indigo-950">{selected.subjectLabel}</span>
            </>
          ) : (
            <span className="text-slate-400">{placeholder}</span>
          )}
        </span>
        <Search className="w-3.5 h-3.5 text-violet-600 shrink-0" />
      </button>

      {open && (
        <div className="rounded-2xl border-2 border-amber-400 bg-white shadow-lg overflow-hidden animate-pop">
          <div className="p-2 bg-purple-50 border-b border-purple-100 space-y-1.5">
            <div className="flex items-center gap-1">
              {(
                [
                  ['all', 'All Subjects'],
                  ['elohim', 'Elohim Academy'],
                  ['preachingAcademy', 'Preaching Academy'],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAcademyFilter(id)}
                  className={`px-2 py-1 rounded-lg border text-[10px] font-black cursor-pointer ${
                    academyFilter === id
                      ? 'bg-indigo-950 border-amber-400 text-amber-200'
                      : 'bg-white border-purple-200 text-slate-600'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type level, book, or subject title..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-purple-300 text-xs font-bold outline-none focus:border-amber-500"
                autoFocus
              />
            </div>
          </div>

          <div className="max-h-52 overflow-y-auto divide-y divide-purple-50 care-scroll">
            {filtered.length === 0 ? (
              <p className="py-6 text-center text-xs font-bold text-slate-400">
                No matching subjects found.
              </p>
            ) : (
              filtered.map((s) => (
                <button
                  key={s.subjectKey}
                  type="button"
                  onClick={() => {
                    onSelect(s);
                    setOpen(false);
                    setQuery('');
                  }}
                  className={`w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-amber-50 cursor-pointer ${
                    s.subjectKey === value ? 'bg-amber-50 font-black' : ''
                  }`}
                >
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-black shrink-0 ${
                      s.academy === 'elohim'
                        ? 'bg-indigo-100 text-indigo-900 border border-indigo-300'
                        : 'bg-teal-100 text-teal-900 border border-teal-300'
                    }`}
                  >
                    {s.sectionId}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-extrabold text-indigo-950 truncate">
                      {s.subjectLabel}
                    </p>
                    <p className="text-[9px] font-bold text-slate-400">
                      {s.academyLabel} · {s.sectionLabel}
                    </p>
                  </div>
                  {s.subjectKey === value && (
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/* ================================================================
   2. Add-to-Target Destination Popup (for + Target / Add All)
   ================================================================ */
export const AddToTargetModal: React.FC<{
  open: boolean;
  title: string;
  monthKey: string;
  goalLabel: string;
  goalOptions: { value: number; label: string }[];
  defaultGoal: number;
  saving?: boolean;
  onConfirm: (payload: {
    period: TargetPeriod;
    weekKey: string;
    startDate: string;
    endDate: string;
    goal: number;
    note: string;
  }) => Promise<void>;
  onClose: () => void;
}> = ({
  open,
  title,
  monthKey,
  goalLabel,
  goalOptions,
  defaultGoal,
  saving = false,
  onConfirm,
  onClose,
}) => {
  const [period, setPeriod] = useState<TargetPeriod>('weekly');
  const [weekKey, setWeekKey] = useState<string>('W1');
  const [startDate, setStartDate] = useState<string>(`${monthKey}-01`);
  const [endDate, setEndDate] = useState<string>(`${monthKey}-01`);
  const [goal, setGoal] = useState<number>(defaultGoal);
  const [note, setNote] = useState<string>('');

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10160] bg-indigo-950/70 backdrop-blur-xs flex items-center justify-center p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden animate-pop">
        <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Target className="w-4 h-4 text-amber-300 shrink-0" />
            <h3 style={{ color: '#FFFFFF' }} className="text-sm font-black truncate">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-xl bg-white/15 text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="space-y-1.5">
            <label className="text-[10px] font-extrabold uppercase text-indigo-900 block">
              Where to Add? (Select Week or Selected Days)
            </label>
            <TargetPeriodSelector
              monthKey={monthKey}
              period={period}
              weekKey={weekKey}
              startDate={startDate}
              endDate={endDate}
              compact={false}
              onChange={(next) => {
                setPeriod(next.period);
                if (next.weekKey) setWeekKey(next.weekKey);
                if (next.startDate !== undefined) setStartDate(next.startDate);
                if (next.endDate !== undefined) setEndDate(next.endDate);
              }}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-extrabold uppercase text-indigo-900 block">
              {goalLabel}
            </label>
            <div className="flex items-center gap-1.5">
              {goalOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setGoal(opt.value)}
                  className={`flex-1 py-1.5 rounded-xl border text-xs font-black cursor-pointer ${
                    goal === opt.value
                      ? 'bg-amber-400 border-amber-500 text-indigo-950'
                      : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-extrabold uppercase text-amber-800 block">
              Note (Optional)
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Write follow-up note or plan..."
              className="w-full px-3 py-2 rounded-xl bg-white border border-amber-300 text-xs font-semibold outline-none focus:border-amber-500 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-purple-200 text-xs font-extrabold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                void onConfirm({
                  period,
                  weekKey: period === 'weekly' ? weekKey : '',
                  startDate: period === 'selected_days' ? startDate : '',
                  endDate: period === 'selected_days' ? endDate : '',
                  goal,
                  note,
                })
              }
              className="care-btn-primary px-4 py-2 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Adding...' : 'Add to Target'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ================================================================
   3. Live-Connected Visit Input Popup (saves to Visit Input week!)
   ================================================================ */
export const TargetVisitModal: React.FC<{
  open: boolean;
  member: Member;
  monthKey: string;
  taskDate?: string;
  fallbackWeekKey?: string;
  existingRecord?: MemberMonthRecord;
  fullHierarchy: HierarchyState;
  careUser: CareUser;
  onSaved: (weekKey: string) => Promise<void>;
  onClose: () => void;
}> = ({
  open,
  member,
  monthKey,
  taskDate,
  fallbackWeekKey,
  existingRecord,
  fullHierarchy,
  careUser,
  onSaved,
  onClose,
}) => {
  const weeks = getMonthWeeks(monthKey);
  const initialWeek = resolveWeekKeyForDate(monthKey, taskDate, fallbackWeekKey);
  const [weekKey, setWeekKey] = useState(initialWeek);
  const existing = existingRecord?.visits?.[weekKey];
  const [visitor1, setVisitor1] = useState(existing?.visitor1 || '');
  const [visitor2, setVisitor2] = useState(existing?.visitor2 || '');
  const [visitor3, setVisitor3] = useState(existing?.visitor3 || '');
  const [unityVisit, setUnityVisit] = useState(Boolean(existing?.unityVisit));
  const [subject, setSubject] = useState(existing?.subject || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const switchWeek = (nextWk: string) => {
    setWeekKey(nextWk);
    const e = existingRecord?.visits?.[nextWk];
    setVisitor1(e?.visitor1 || '');
    setVisitor2(e?.visitor2 || '');
    setVisitor3(e?.visitor3 || '');
    setUnityVisit(Boolean(e?.unityVisit));
    setSubject(e?.subject || '');
  };

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      const entry: VisitWeekEntry = {
        visitor1: visitor1.trim(),
        visitor2: visitor2.trim(),
        visitor3: visitor3.trim(),
        unityVisit,
        subject: subject.trim(),
        savedAt: Date.now(),
      };
      await saveVisitWeek(monthKey, member, weekKey, entry, careUser);
      await onSaved(weekKey);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save Visit entry.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10170] bg-indigo-950/75 backdrop-blur-xs flex items-center justify-center p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden animate-pop">
        <div className="px-4 py-3 bg-gradient-to-r from-rose-800 via-pink-700 to-purple-900 border-b-2 border-amber-400 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Home className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h3 style={{ color: '#FFFFFF' }} className="text-sm font-black truncate">
                Visit Input · {member.name}
              </h3>
              <p className="text-[10px] font-bold text-amber-100/90">
                Connects live to Input → Visit ({weekKey})
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-xl bg-white/15 text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {error && (
            <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-300 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <div className="space-y-1">
            <label className="text-[10px] font-extrabold uppercase text-indigo-900 block">
              Week (Auto-matched from task date)
            </label>
            <div className="flex flex-wrap gap-1">
              {weeks.map((w) => (
                <button
                  key={w.weekKey}
                  type="button"
                  onClick={() => switchWeek(w.weekKey)}
                  title={w.rangeLabel}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-black cursor-pointer ${
                    weekKey === w.weekKey
                      ? 'bg-rose-700 border-amber-300 text-white'
                      : 'bg-white border-purple-200 text-slate-700'
                  }`}
                >
                  {w.shortLabel} ({w.rangeLabel})
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div>
              <label className="text-[10px] font-extrabold uppercase text-pink-700 block mb-1">
                Visitor 1 (From Whole Zion)
              </label>
              <MemberSearchPicker
                value={visitor1}
                onSelect={(m) => setVisitor1(m?.name || '')}
                members={fullHierarchy.members}
                hierarchy={fullHierarchy}
                placeholder="Search Visitor 1..."
                tone="pink"
                compact={false}
              />
            </div>
            <div>
              <label className="text-[10px] font-extrabold uppercase text-violet-700 block mb-1">
                Visitor 2 (Optional)
              </label>
              <MemberSearchPicker
                value={visitor2}
                onSelect={(m) => setVisitor2(m?.name || '')}
                members={fullHierarchy.members}
                hierarchy={fullHierarchy}
                placeholder="Search Visitor 2..."
                tone="violet"
                compact={false}
              />
            </div>
            <div>
              <label className="text-[10px] font-extrabold uppercase text-sky-700 block mb-1">
                Visitor 3 (Optional)
              </label>
              <MemberSearchPicker
                value={visitor3}
                onSelect={(m) => setVisitor3(m?.name || '')}
                members={fullHierarchy.members}
                hierarchy={fullHierarchy}
                placeholder="Search Visitor 3..."
                tone="sky"
                compact={false}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setUnityVisit((v) => !v)}
            className={`w-full px-3 py-2 rounded-xl border-2 text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer ${
              unityVisit
                ? 'bg-violet-600 border-violet-800 text-white'
                : 'bg-purple-50 border-purple-200 text-indigo-950'
            }`}
          >
            <HeartHandshake className="w-4 h-4" />
            {unityVisit ? 'Unity Visit ✓' : 'Mark as Unity Visit'}
          </button>

          <div>
            <label className="text-[10px] font-extrabold uppercase text-slate-600 block mb-1">
              Subject / Visit Note
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Write visit summary / topic..."
              className="w-full px-3 py-2 rounded-xl bg-white border border-purple-300 text-xs font-semibold outline-none focus:border-amber-500 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-purple-200 text-xs font-extrabold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="care-btn-primary px-5 py-2 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Visit & Mark Done'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ================================================================
   4. Live-Connected Study Input Popup (saves to `studies` collection!)
   ================================================================ */
export const TargetStudyModal: React.FC<{
  open: boolean;
  member: Member;
  defaultDate?: string;
  defaultSubjectKey?: string;
  fullHierarchy: HierarchyState;
  careUser: CareUser;
  source?: 'study' | 'target';
  onSaved: (studyId: string) => Promise<void>;
  onClose: () => void;
}> = ({
  open,
  member,
  defaultDate,
  defaultSubjectKey,
  fullHierarchy,
  careUser,
  source = 'target',
  onSaved,
  onClose,
}) => {
  const [date, setDate] = useState(defaultDate || new Date().toISOString().slice(0, 10));
  const [subjectKey, setSubjectKey] = useState(defaultSubjectKey || '');
  const [preacher, setPreacher] = useState<Member | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const chosenSubject = findStudySubject(subjectKey);

  const handleSave = async () => {
    if (!chosenSubject) {
      setError('Please select a Study subject.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const id = await createStudyEntry(
        {
          member,
          academy: chosenSubject.academy,
          sectionLabel: chosenSubject.sectionLabel,
          subjectKey: chosenSubject.subjectKey,
          subjectLabel: chosenSubject.subjectLabel,
          date,
          preacherId: preacher?.id || '',
          preacherName: preacher?.name || '',
          note,
          source,
        },
        careUser
      );
      await onSaved(id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save Study entry.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10170] bg-indigo-950/75 backdrop-blur-xs flex items-center justify-center p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden animate-pop">
        <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-purple-900 to-teal-800 border-b-2 border-amber-400 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <GraduationCap className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h3 style={{ color: '#FFFFFF' }} className="text-sm font-black truncate">
                Study Input · {member.name}
              </h3>
              <p className="text-[10px] font-bold text-amber-100/90">
                Connects live to Input → Study
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-xl bg-white/15 text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 max-h-[82vh] overflow-y-auto care-scroll">
          {error && (
            <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-300 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] font-extrabold uppercase text-indigo-900 block mb-1">
                Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-purple-300 text-xs font-bold outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="text-[10px] font-extrabold uppercase text-teal-800 block mb-1">
                Preacher (Whole Zion Search)
              </label>
              <MemberSearchPicker
                value={preacher?.name || ''}
                onSelect={(m) => setPreacher(m)}
                members={fullHierarchy.members}
                hierarchy={fullHierarchy}
                placeholder="Search preacher name..."
                tone="teal"
                compact={false}
              />
            </div>
          </div>

          <div>
            <label className="text-[10px] font-extrabold uppercase text-violet-800 block mb-1">
              Select Subject (Elohim &amp; Preaching Academy)
            </label>
            <StudySubjectPicker
              value={subjectKey}
              onSelect={(s) => setSubjectKey(s.subjectKey)}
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
              className="w-full px-3 py-2 rounded-xl bg-white border border-purple-300 text-xs font-semibold outline-none focus:border-amber-500 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-purple-200 text-xs font-extrabold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !chosenSubject}
              onClick={handleSave}
              className="care-btn-primary px-5 py-2 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Study & Mark Done'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

/* ================================================================
   5. Target Tasks Section (sits right ABOVE Note on every Target Card!)
   ================================================================ */
export const TargetTasksSection: React.FC<{
  member: Member;
  monthKey: string;
  targetWeekKey?: string;
  tasks: TargetTaskItem[];
  existingRecord?: MemberMonthRecord;
  fullHierarchy: HierarchyState;
  careUser: CareUser | null;
  disabled?: boolean;
  onUpdateTasks: (nextTasks: TargetTaskItem[]) => Promise<void>;
}> = ({
  member,
  monthKey,
  targetWeekKey,
  tasks,
  existingRecord,
  fullHierarchy,
  careUser,
  disabled = false,
  onUpdateTasks,
}) => {
  const [adding, setAdding] = useState(false);
  const [newType, setNewType] = useState<'visit' | 'study'>('visit');
  const [newDate, setNewDate] = useState<string>('');
  const [newSubjectKey, setNewSubjectKey] = useState<string>('');
  const [newTitle, setNewTitle] = useState<string>('');
  const [activeVisitTask, setActiveVisitTask] = useState<TargetTaskItem | null>(null);
  const [activeStudyTask, setActiveStudyTask] = useState<TargetTaskItem | null>(null);

  const handleAddTask = async () => {
    const subj = newType === 'study' ? findStudySubject(newSubjectKey) : undefined;
    if (newType === 'study' && !subj) return;
    const item: TargetTaskItem = {
      id: `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: newType,
      date: newDate || undefined,
      title: newType === 'visit' ? newTitle.trim() || 'Visit Member' : subj?.subjectLabel,
      ...(subj
        ? {
            academy: subj.academy,
            sectionLabel: subj.sectionLabel,
            subjectKey: subj.subjectKey,
            subjectLabel: subj.subjectLabel,
          }
        : {}),
      done: false,
    };
    await onUpdateTasks([...tasks, item]);
    setNewDate('');
    setNewSubjectKey('');
    setNewTitle('');
    setAdding(false);
  };

  const handleDeleteTask = async (id: string) => {
    await onUpdateTasks(tasks.filter((t) => t.id !== id));
  };

  const handleToggleCheckbox = (task: TargetTaskItem) => {
    if (task.done) {
      void onUpdateTasks(
        tasks.map((t) => (t.id === task.id ? { ...t, done: false } : t))
      );
      return;
    }
    if (task.type === 'visit') {
      setActiveVisitTask(task);
    } else {
      setActiveStudyTask(task);
    }
  };

  return (
    <div className="space-y-1.5 pt-1 border-t border-purple-100">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-extrabold uppercase text-violet-800 inline-flex items-center gap-1">
          <ListChecks className="w-3 h-3" />
          Tasks ({tasks.filter((t) => t.done).length}/{tasks.length})
        </span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setAdding((v) => !v)}
          className="px-2 py-0.5 rounded-lg bg-violet-50 hover:bg-violet-100 border border-violet-300 text-violet-900 text-[10px] font-black inline-flex items-center gap-0.5 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-3 h-3" />
          Add Task
        </button>
      </div>

      {adding && (
        <div className="p-2.5 rounded-xl bg-violet-50/70 border border-violet-300 space-y-2 animate-pop">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setNewType('visit')}
              className={`flex-1 py-1 rounded-lg border text-[11px] font-black inline-flex items-center justify-center gap-1 cursor-pointer ${
                newType === 'visit'
                  ? 'bg-rose-700 border-amber-300 text-white'
                  : 'bg-white border-purple-200 text-slate-700'
              }`}
            >
              <Home className="w-3 h-3" />
              Visit
            </button>
            <button
              type="button"
              onClick={() => setNewType('study')}
              className={`flex-1 py-1 rounded-lg border text-[11px] font-black inline-flex items-center justify-center gap-1 cursor-pointer ${
                newType === 'study'
                  ? 'bg-indigo-950 border-amber-400 text-amber-200'
                  : 'bg-white border-purple-200 text-slate-700'
              }`}
            >
              <BookOpen className="w-3 h-3" />
              Study
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <input
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="flex-1 px-2 py-1 rounded-lg bg-white border border-purple-200 text-[11px] font-bold outline-none"
            />
            <span className="text-[9px] font-bold text-slate-400 shrink-0">(Optional Date)</span>
          </div>

          {newType === 'visit' ? (
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Visit task note (optional)..."
              className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-purple-200 text-[11px] font-semibold outline-none"
            />
          ) : (
            <StudySubjectPicker
              value={newSubjectKey}
              onSelect={(s) => setNewSubjectKey(s.subjectKey)}
            />
          )}

          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="px-2.5 py-1 rounded-lg border border-purple-200 bg-white text-[10px] font-extrabold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={newType === 'study' && !newSubjectKey}
              onClick={() => void handleAddTask()}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black cursor-pointer disabled:opacity-50"
            >
              Save Task
            </button>
          </div>
        </div>
      )}

      {tasks.length > 0 && (
        <div className="space-y-1">
          {tasks.map((task) => (
            <div
              key={task.id}
              className={`px-2 py-1.5 rounded-xl border flex items-center justify-between gap-2 text-[11px] ${
                task.done
                  ? 'bg-emerald-50/70 border-emerald-300 text-emerald-900'
                  : task.type === 'visit'
                  ? 'bg-rose-50/50 border-rose-200 text-indigo-950'
                  : 'bg-indigo-50/50 border-indigo-200 text-indigo-950'
              }`}
            >
              <button
                type="button"
                onClick={() => handleToggleCheckbox(task)}
                className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                title={
                  task.done
                    ? 'Completed — click to uncheck'
                    : task.type === 'visit'
                    ? 'Check to open Visit Input & save'
                    : 'Check to open Study Input & save'
                }
              >
                {task.done ? (
                  <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-violet-600 shrink-0" />
                )}
                <span
                  className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase shrink-0 ${
                    task.type === 'visit'
                      ? 'bg-rose-200/80 text-rose-900'
                      : 'bg-indigo-200/80 text-indigo-900'
                  }`}
                >
                  {task.type === 'visit' ? 'Visit' : 'Study'}
                </span>
                <span className={`font-bold truncate ${task.done ? 'line-through opacity-75' : ''}`}>
                  {task.type === 'study' ? task.subjectLabel || task.title : task.title || 'Visit'}
                </span>
                {task.date && (
                  <span className="text-[9px] font-extrabold text-slate-500 shrink-0">
                    {task.date.slice(5)}
                  </span>
                )}
              </button>

              {task.done && (
                <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              )}

              <button
                type="button"
                onClick={() => void handleDeleteTask(task.id)}
                className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                title="Remove task"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {activeVisitTask && careUser && (
        <TargetVisitModal
          open={true}
          member={member}
          monthKey={monthKey}
          taskDate={activeVisitTask.date}
          fallbackWeekKey={targetWeekKey}
          existingRecord={existingRecord}
          fullHierarchy={fullHierarchy}
          careUser={careUser}
          onSaved={async (linkedWeekKey) => {
            await onUpdateTasks(
              tasks.map((t) =>
                t.id === activeVisitTask.id
                  ? { ...t, done: true, doneAt: Date.now(), linkedWeekKey }
                  : t
              )
            );
          }}
          onClose={() => setActiveVisitTask(null)}
        />
      )}

      {activeStudyTask && careUser && (
        <TargetStudyModal
          open={true}
          member={member}
          defaultDate={activeStudyTask.date}
          defaultSubjectKey={activeStudyTask.subjectKey}
          fullHierarchy={fullHierarchy}
          careUser={careUser}
          source="target"
          onSaved={async (linkedStudyId) => {
            await onUpdateTasks(
              tasks.map((t) =>
                t.id === activeStudyTask.id
                  ? { ...t, done: true, doneAt: Date.now(), linkedStudyId }
                  : t
              )
            );
          }}
          onClose={() => setActiveStudyTask(null)}
        />
      )}
    </div>
  );
};
