import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  AttendanceFocusBucket,
  AttendanceTargetEntry,
  CareUser,
  HierarchyState,
  Member,
  MemberMonthRecord,
  TargetPeriod,
  TargetTaskItem,
} from '../types/care';
import {
  AddToTargetModal,
  TargetTasksSection,
} from './StudyAndVisitModals';
import {
  batchAddAttendanceTargets,
  removeAttendanceTarget,
  saveAttendanceTarget,
} from '../services/careService';
import { computeAttendanceTargetProgress } from '../utils/targetProgress';
import {
  TargetPeriodSelector,
  TargetProgressBar,
  TargetSummaryBar,
  type TargetFilterValue,
} from './TargetPeriodControls';
import { formatMonthTitle } from '../utils/calendar';
import { getMemberHierarchyFields, memberMatchesSearch } from '../utils/scope';
import { stripPrefixNum } from '../utils/ordering';
import { emitOpenMemberProfile } from '../utils/careEvents';
import { formatLifeNumber } from '../utils/lifeNumber';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Crosshair,
  Phone,
  Plus,
  Save,
  Search,
  Sparkles,
  StickyNote,
  Target,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

export interface AttendanceRowLite {
  member: Member;
  stats: {
    attendanceTotal: number;
    is1W: boolean;
    is4W: boolean;
  };
  lastTotal: number;
  twoTotal: number;
  threeTotal: number;
}

const MonthTrendPills: React.FC<{
  thisVal: number;
  lastVal: number;
  twoVal: number;
  threeVal: number;
}> = ({ thisVal, lastVal, twoVal, threeVal }) => (
  <div className="inline-flex items-center gap-1 shrink-0 flex-wrap justify-end">
    <span
      title={`This Month: ${thisVal}`}
      className="px-1.5 py-0.5 rounded-md bg-violet-100 border border-violet-300 text-violet-900 text-[10px] font-black tabular-nums leading-tight"
    >
      T:{thisVal}
    </span>
    <span
      title={`Last Month: ${lastVal}`}
      className="px-1.5 py-0.5 rounded-md bg-indigo-100 border border-indigo-300 text-indigo-900 text-[10px] font-black tabular-nums leading-tight"
    >
      L:{lastVal}
    </span>
    <span
      title={`2 Months Ago: ${twoVal}`}
      className="px-1.5 py-0.5 rounded-md bg-sky-100 border border-sky-300 text-sky-900 text-[10px] font-black tabular-nums leading-tight"
    >
      2M:{twoVal}
    </span>
    <span
      title={`3 Months Ago: ${threeVal}`}
      className="px-1.5 py-0.5 rounded-md bg-slate-100 border border-slate-300 text-slate-700 text-[10px] font-black tabular-nums leading-tight"
    >
      3M:{threeVal}
    </span>
  </div>
);

const FOCUS_BUCKETS: {
  id: AttendanceFocusBucket;
  label: string;
  short: string;
  sublabel: string;
  activeCls: string;
  badgeCls: string;
  borderCls: string;
  match: (total: number) => boolean;
}[] = [
  {
    id: '1w',
    label: 'For 1 Worship : 0 Worship',
    short: 'For 1W',
    sublabel: '0 Worship',
    activeCls: 'from-rose-600 to-amber-600 border-amber-300 text-white',
    badgeCls: 'bg-rose-100 border-rose-400 text-rose-900',
    borderCls: 'border-l-rose-500',
    match: (t) => t === 0,
  },
  {
    id: '2w',
    label: 'For 2 Worship : 1 Worship',
    short: 'For 2W',
    sublabel: '1 Worship',
    activeCls: 'from-amber-600 to-yellow-600 border-amber-200 text-white',
    badgeCls: 'bg-amber-100 border-amber-400 text-amber-900',
    borderCls: 'border-l-amber-500',
    match: (t) => t === 1,
  },
  {
    id: '3w',
    label: 'For 3 Worship : 2 Worship',
    short: 'For 3W',
    sublabel: '2 Worship',
    activeCls: 'from-sky-600 to-indigo-700 border-amber-300 text-white',
    badgeCls: 'bg-sky-100 border-sky-400 text-sky-900',
    borderCls: 'border-l-sky-500',
    match: (t) => t === 2,
  },
  {
    id: '4w',
    label: 'For 4 Worship : 3 Worship',
    short: 'For 4W',
    sublabel: '3 Worship',
    activeCls: 'from-violet-700 via-purple-700 to-emerald-600 border-amber-300 text-white',
    badgeCls: 'bg-emerald-100 border-emerald-500 text-emerald-900',
    borderCls: 'border-l-emerald-500',
    match: (t) => t === 3,
  },
];

function pct(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((part / total) * 100);
}

interface AttendanceFocusPanelProps {
  monthKey: string;
  rows: AttendanceRowLite[];
  fullHierarchy: HierarchyState;
  careUser: CareUser | null;
  targetsByMember: Record<string, AttendanceTargetEntry>;
  bucket: AttendanceFocusBucket;
  onBucketChange: (next: AttendanceFocusBucket) => void;
  onOpenTargetView: () => void;
}

export const AttendanceFocusPanel: React.FC<AttendanceFocusPanelProps> = ({
  monthKey,
  rows,
  fullHierarchy,
  careUser,
  targetsByMember,
  bucket,
  onBucketChange,
  onOpenTargetView,
}) => {
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [addPopup, setAddPopup] = useState<{
    mode: 'single' | 'bulk';
    member?: Member;
    defaultGoal: number;
    title: string;
  } | null>(null);

  const showNotice = (msg: string) => {
    setNoticeMsg(msg);
    window.setTimeout(() => setNoticeMsg((c) => (c === msg ? null : c)), 2500);
  };

  const fourPlusDoneCount = useMemo(
    () => rows.filter((r) => r.stats.attendanceTotal >= 4).length,
    [rows]
  );

  const bucketCounts = useMemo(() => {
    const counts: Record<AttendanceFocusBucket, number> = {
      '1w': 0,
      '2w': 0,
      '3w': 0,
      '4w': 0,
    };
    rows.forEach((r) => {
      const t = r.stats.attendanceTotal;
      if (t === 0) counts['1w'] += 1;
      else if (t === 1) counts['2w'] += 1;
      else if (t === 2) counts['3w'] += 1;
      else if (t === 3) counts['4w'] += 1;
    });
    return counts;
  }, [rows]);

  const activeMeta = FOCUS_BUCKETS.find((b) => b.id === bucket) || FOCUS_BUCKETS[0];

  const filteredMembers = useMemo(() => {
    let list = rows.filter((r) => activeMeta.match(r.stats.attendanceTotal));
    if (search.trim()) {
      list = list.filter((r) => memberMatchesSearch(r.member, search, fullHierarchy));
    }
    return list;
  }, [rows, activeMeta, search, fullHierarchy]);

  const handleToggleTarget = async (row: AttendanceRowLite) => {
    if (!careUser) return;
    setErrorMsg(null);
    const existing = targetsByMember[row.member.id];
    if (existing) {
      setBusyId(row.member.id);
      try {
        await removeAttendanceTarget(monthKey, row.member.id);
        showNotice(`Removed ${row.member.name} from Target`);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Could not update Target list. Please check connection & Firestore rules.'
        );
      } finally {
        setBusyId(null);
      }
      return;
    }
    const suggestedGoal =
      bucket === '1w' ? 1 : bucket === '2w' ? 2 : bucket === '3w' ? 3 : 4;
    setAddPopup({
      mode: 'single',
      member: row.member,
      defaultGoal: suggestedGoal,
      title: `Add ${row.member.name} to Target`,
    });
  };

  const handleAddAllVisible = async () => {
    if (!careUser || filteredMembers.length === 0) return;
    const toAdd = filteredMembers.filter((r) => !targetsByMember[r.member.id]);
    if (toAdd.length === 0) {
      showNotice('All visible members are already in Target');
      return;
    }
    const suggestedGoal =
      bucket === '1w' ? 1 : bucket === '2w' ? 2 : bucket === '3w' ? 3 : 4;
    setAddPopup({
      mode: 'bulk',
      defaultGoal: suggestedGoal,
      title: `Add ${toAdd.length} Member(s) to Target`,
    });
  };

  const handleConfirmAddPopup = async (payload: {
    period: TargetPeriod;
    weekKey: string;
    startDate: string;
    endDate: string;
    goal: number;
    note: string;
  }) => {
    if (!careUser || !addPopup) return;
    setErrorMsg(null);
    const periodSpec = {
      period: payload.period,
      weekKey: payload.weekKey,
      startDate: payload.startDate,
      endDate: payload.endDate,
    };
    if (addPopup.mode === 'single' && addPopup.member) {
      setBusyId(addPopup.member.id);
      try {
        await saveAttendanceTarget(
          monthKey,
          addPopup.member,
          { note: payload.note, goalWorship: payload.goal, ...periodSpec },
          careUser,
          true
        );
        showNotice(`Added ${addPopup.member.name} to Target`);
        setAddPopup(null);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to add member to Target.');
      } finally {
        setBusyId(null);
      }
    } else {
      const toAdd = filteredMembers.filter((r) => !targetsByMember[r.member.id]);
      if (toAdd.length === 0) {
        setAddPopup(null);
        return;
      }
      setBulkBusy(true);
      try {
        const existingIds = new Set(Object.values(targetsByMember).map((t) => t.id));
        await batchAddAttendanceTargets(
          monthKey,
          toAdd.map((r) => r.member),
          payload.note,
          payload.goal,
          careUser,
          existingIds,
          periodSpec
        );
        showNotice(`Added ${toAdd.length} member(s) to Target`);
        setAddPopup(null);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to add members to Target.');
      } finally {
        setBulkBusy(false);
      }
    }
  };

  return (
    <div className="space-y-3">
      {/* Header Banner */}
      <div className="care-card rounded-3xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-700 via-purple-800 to-amber-600 border border-amber-300 text-white flex items-center justify-center shadow-sm shrink-0">
              <Crosshair className="w-5 h-5 text-amber-200" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-indigo-950 flex items-center gap-1.5">
                Attendance Focus · {formatMonthTitle(monthKey)}
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-400 text-emerald-900 text-[9px] font-black uppercase">
                  Auto
                </span>
              </h3>
              <p className="text-[11px] font-bold text-slate-600">
                Automatic from this month&apos;s Attendance Total ({rows.length} members · 4W+ done:{' '}
                <strong className="text-emerald-700">{fourPlusDoneCount}</strong>)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenTargetView}
            className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-500 text-amber-950 text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Target className="w-3.5 h-3.5 text-amber-700" />
            Target List ({Object.keys(targetsByMember).length})
          </button>
        </div>

        {/* Compact & Cute For 1–4 Worship Mini Cards (This Month) */}
        <div className="flex flex-wrap items-center gap-1.5">
          {FOCUS_BUCKETS.map((b) => {
            const count = bucketCounts[b.id];
            const isActive = bucket === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onBucketChange(b.id)}
                className={`px-2.5 py-1.5 rounded-xl border text-left transition-all cursor-pointer inline-flex items-center gap-2 ${
                  isActive
                    ? `bg-gradient-to-r ${b.activeCls} shadow-sm scale-[1.02]`
                    : `bg-white hover:bg-amber-50/70 border-purple-200 border-l-[3px] ${b.borderCls}`
                }`}
              >
                <div className="leading-tight">
                  <div
                    className={`text-[10px] font-black whitespace-nowrap ${
                      isActive ? 'text-amber-50' : 'text-indigo-950'
                    }`}
                  >
                    {b.label}
                  </div>
                  <div
                    className={`text-[9px] font-bold ${
                      isActive ? 'text-white/80' : 'text-slate-400'
                    }`}
                  >
                    {pct(count, rows.length)}% · This Month
                  </div>
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded-lg text-xs font-black tabular-nums ${
                    isActive ? 'bg-white/25 text-white' : 'bg-purple-100 text-indigo-950'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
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

      {noticeMsg && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-400 px-3.5 py-2 text-xs font-extrabold text-emerald-900 flex items-center gap-2 animate-pop">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          {noticeMsg}
        </div>
      )}

      {/* Selected Focus Bucket Members List */}
      <div className="care-card rounded-3xl overflow-hidden">
        <div className="px-3.5 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span style={{ color: '#FFFFFF' }} className="text-xs sm:text-sm font-black">
              {activeMeta.label} Members ({filteredMembers.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name / Life No..."
                className="w-44 sm:w-52 pl-8 pr-2.5 py-1.5 rounded-xl bg-white text-xs font-bold text-slate-800 outline-none border border-amber-300"
              />
            </div>
            {filteredMembers.length > 0 && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={handleAddAllVisible}
                className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-indigo-950 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {bulkBusy ? 'Adding...' : 'Add All to Target'}
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-purple-100 max-h-[60vh] overflow-y-auto care-scroll">
          {filteredMembers.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-extrabold text-slate-600">
                No members currently in {activeMeta.label}.
              </p>
              <p className="text-[11px] font-semibold text-slate-400">
                This list updates automatically from this month&apos;s Attendance Total.
              </p>
            </div>
          ) : (
            filteredMembers.map((row, idx) => {
              const { member, stats, lastTotal, twoTotal, threeTotal } = row;
              const f = getMemberHierarchyFields(member, fullHierarchy);
              const inTarget = Boolean(targetsByMember[member.id]);
              const isBusy = busyId === member.id;
              return (
                <div
                  key={member.id}
                  className={`px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 hover:bg-amber-50/50 transition-colors ${
                    inTarget ? 'bg-amber-50/40' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="min-w-[26px] h-6 px-1 rounded-lg bg-purple-100 text-indigo-950 text-[11px] font-black tabular-nums flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => emitOpenMemberProfile(member)}
                        className="font-extrabold text-xs sm:text-sm text-indigo-950 hover:text-violet-700 hover:underline truncate block text-left cursor-pointer"
                      >
                        {member.name}
                      </button>
                      <p className="text-[10px] font-bold text-slate-500 truncate">
                        {f.area} · {f.age} · G{stripPrefixNum(f.group)} · U{stripPrefixNum(f.unit)}
                        {member.lifeNumber ? ` · ${formatLifeNumber(member.lifeNumber, careUser, member.id)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                    <MonthTrendPills
                      thisVal={stats.attendanceTotal}
                      lastVal={lastTotal}
                      twoVal={twoTotal}
                      threeVal={threeTotal}
                    />
                    {member.phone && (
                      <a
                        href={`tel:${member.phone}`}
                        className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-700"
                        title={`Call ${member.phone}`}
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleTarget(row)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition-all disabled:opacity-50 ${
                        inTarget
                          ? 'bg-amber-400 border-amber-500 text-indigo-950 hover:bg-rose-100 hover:border-rose-400 hover:text-rose-800'
                          : 'bg-white border-violet-300 text-violet-800 hover:bg-violet-600 hover:text-white hover:border-violet-700'
                      }`}
                      title={inTarget ? 'Click to remove from Target list' : 'Add member to Target list'}
                    >
                      {inTarget ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5" />
                          Target
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          Target
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {addPopup && (
        <AddToTargetModal
          key={`${addPopup.mode}-${addPopup.member?.id || 'bulk'}`}
          open={true}
          title={addPopup.title}
          monthKey={monthKey}
          goalLabel="Goal Worship"
          goalOptions={[
            { value: 1, label: '1W' },
            { value: 2, label: '2W' },
            { value: 3, label: '3W' },
            { value: 4, label: '4W' },
          ]}
          defaultGoal={addPopup.defaultGoal}
          saving={bulkBusy || Boolean(addPopup.member && busyId === addPopup.member.id)}
          onConfirm={handleConfirmAddPopup}
          onClose={() => setAddPopup(null)}
        />
      )}
    </div>
  );
};

interface AttendanceTargetPanelProps {
  monthKey: string;
  rows: AttendanceRowLite[];
  recordsByMember: Record<string, MemberMonthRecord>;
  fullHierarchy: HierarchyState;
  careUser: CareUser | null;
  targetsByMember: Record<string, AttendanceTargetEntry>;
  requestedPeriodFilter?: TargetFilterValue;
  requestedPeriodTs?: number;
}

export const AttendanceTargetPanel: React.FC<AttendanceTargetPanelProps> = ({
  monthKey,
  rows,
  recordsByMember,
  fullHierarchy,
  careUser,
  targetsByMember,
  requestedPeriodFilter,
  requestedPeriodTs,
}) => {
  const [search, setSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [noteFilter, setNoteFilter] = useState<'all' | 'has_note' | 'no_note'>('all');
  const [periodFilter, setPeriodFilter] = useState<TargetFilterValue>(
    requestedPeriodFilter || 'all'
  );

  useEffect(() => {
    if (requestedPeriodFilter !== undefined) {
      setPeriodFilter(requestedPeriodFilter);
    }
  }, [requestedPeriodFilter, requestedPeriodTs]);
  const [goalFilter, setGoalFilter] = useState<number | 'all'>('all');
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastMonthBucket, setLastMonthBucket] = useState<AttendanceFocusBucket | null>(null);
  const [lastMonthSearch, setLastMonthSearch] = useState('');
  const [lastBulkBusy, setLastBulkBusy] = useState(false);
  const [lastAddPopup, setLastAddPopup] = useState<{
    mode: 'single' | 'bulk';
    member?: Member;
    defaultGoal: number;
    title: string;
  } | null>(null);

  // Picker Modal State
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerWorshipFilter, setPickerWorshipFilter] = useState<'all' | '0w' | '1w' | '2w' | '3w' | '4w'>('all');
  const [pickerSelected, setPickerSelected] = useState<Set<string>>(new Set());
  const [pickerGoal, setPickerGoal] = useState<number>(4);
  const [pickerPeriod, setPickerPeriod] = useState<TargetPeriod>('weekly');
  const [pickerWeekKey, setPickerWeekKey] = useState<string>('W1');
  const [pickerStartDate, setPickerStartDate] = useState<string>(`${monthKey}-01`);
  const [pickerEndDate, setPickerEndDate] = useState<string>(`${monthKey}-01`);
  const [pickerNote, setPickerNote] = useState('');
  const [pickerSaving, setPickerSaving] = useState(false);

  const rowsByMemberId = useMemo(() => {
    const map = new Map<string, AttendanceRowLite>();
    rows.forEach((r) => map.set(r.member.id, r));
    return map;
  }, [rows]);

  const allTargetEntries = useMemo(() => {
    return rows
      .filter((r) => Boolean(targetsByMember[r.member.id]))
      .map((r) => {
        const target = targetsByMember[r.member.id];
        const goal = target.goalWorship || 4;
        const progress = computeAttendanceTargetProgress(
          recordsByMember[r.member.id],
          monthKey,
          r.stats.attendanceTotal,
          goal,
          target
        );
        return { row: r, target, progress };
      });
  }, [rows, targetsByMember, recordsByMember, monthKey]);

  const periodCounts = useMemo(() => {
    const weekCounts: Record<string, number> = { W1: 0, W2: 0, W3: 0, W4: 0, W5: 0 };
    let selectedDays = 0;
    allTargetEntries.forEach(({ target, progress }) => {
      if (progress.periodType === 'selected_days') {
        selectedDays += 1;
      } else if (progress.periodType === 'weekly') {
        const wk = target.weekKey || 'W1';
        weekCounts[wk] = (weekCounts[wk] || 0) + 1;
      }
    });
    return { weekCounts, selectedDays };
  }, [allTargetEntries]);

  const goalCounts = useMemo(() => {
    const c: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    allTargetEntries.forEach(({ target }) => {
      const g = target.goalWorship || 4;
      c[g] = (c[g] || 0) + 1;
    });
    return c;
  }, [allTargetEntries]);

  const summaryProgress = useMemo(() => {
    const total = allTargetEntries.length;
    if (total === 0) return { total: 0, reached: 0, avgPct: 0 };
    let reached = 0;
    let sumPct = 0;
    allTargetEntries.forEach(({ progress }) => {
      if (progress.reached) reached += 1;
      sumPct += progress.pct;
    });
    return { total, reached, avgPct: Math.round(sumPct / total) };
  }, [allTargetEntries]);

  const targetRows = useMemo(() => {
    let list = allTargetEntries;
    if (periodFilter === 'selected_days') {
      list = list.filter(({ progress }) => progress.periodType === 'selected_days');
    } else if (periodFilter !== 'all') {
      list = list.filter(
        ({ target, progress }) =>
          progress.periodType === 'weekly' && (target.weekKey || 'W1') === periodFilter
      );
    }
    if (goalFilter !== 'all') {
      list = list.filter(({ target }) => (target.goalWorship || 4) === goalFilter);
    }
    if (search.trim()) {
      list = list.filter(
        ({ row, target }) =>
          memberMatchesSearch(row.member, search, fullHierarchy) ||
          (target.note || '').toLowerCase().includes(search.trim().toLowerCase())
      );
    }
    if (noteFilter === 'has_note') list = list.filter(({ target }) => Boolean(target.note?.trim()));
    if (noteFilter === 'no_note') list = list.filter(({ target }) => !target.note?.trim());

    return list;
  }, [allTargetEntries, periodFilter, goalFilter, search, noteFilter, fullHierarchy]);

  const goalAchievedCount = summaryProgress.reached;

  const lastMonthCounts = useMemo(() => {
    const counts: Record<AttendanceFocusBucket, number> = {
      '1w': 0,
      '2w': 0,
      '3w': 0,
      '4w': 0,
    };
    rows.forEach((r) => {
      const t = r.lastTotal;
      if (t === 0) counts['1w'] += 1;
      else if (t === 1) counts['2w'] += 1;
      else if (t === 2) counts['3w'] += 1;
      else if (t === 3) counts['4w'] += 1;
    });
    return counts;
  }, [rows]);

  const activeLastMeta = lastMonthBucket
    ? FOCUS_BUCKETS.find((b) => b.id === lastMonthBucket) || null
    : null;

  const lastMonthMembers = useMemo(() => {
    if (!activeLastMeta) return [];
    let list = rows.filter((r) => activeLastMeta.match(r.lastTotal));
    if (lastMonthSearch.trim()) {
      list = list.filter((r) => memberMatchesSearch(r.member, lastMonthSearch, fullHierarchy));
    }
    return list;
  }, [rows, activeLastMeta, lastMonthSearch, fullHierarchy]);

  const handleToggleTargetQuick = async (row: AttendanceRowLite, goalNum: number) => {
    if (!careUser) return;
    setErrorMsg(null);
    if (targetsByMember[row.member.id]) {
      setBusyId(row.member.id);
      try {
        await removeAttendanceTarget(monthKey, row.member.id);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to update target.');
      } finally {
        setBusyId(null);
      }
      return;
    }
    setLastAddPopup({
      mode: 'single',
      member: row.member,
      defaultGoal: goalNum,
      title: `Add ${row.member.name} to Target`,
    });
  };

  const handleAddAllLastMonth = async () => {
    if (!careUser || !lastMonthBucket || lastMonthMembers.length === 0) return;
    const toAdd = lastMonthMembers.filter((r) => !targetsByMember[r.member.id]);
    if (toAdd.length === 0) return;
    const goalNum =
      lastMonthBucket === '1w' ? 1 : lastMonthBucket === '2w' ? 2 : lastMonthBucket === '3w' ? 3 : 4;
    setLastAddPopup({
      mode: 'bulk',
      defaultGoal: goalNum,
      title: `Add ${toAdd.length} Last-Month Member(s) to Target`,
    });
  };

  const handleConfirmLastAddPopup = async (payload: {
    period: TargetPeriod;
    weekKey: string;
    startDate: string;
    endDate: string;
    goal: number;
    note: string;
  }) => {
    if (!careUser || !lastAddPopup) return;
    setErrorMsg(null);
    const periodSpec = {
      period: payload.period,
      weekKey: payload.weekKey,
      startDate: payload.startDate,
      endDate: payload.endDate,
    };
    if (lastAddPopup.mode === 'single' && lastAddPopup.member) {
      setBusyId(lastAddPopup.member.id);
      try {
        await saveAttendanceTarget(
          monthKey,
          lastAddPopup.member,
          { note: payload.note, goalWorship: payload.goal, ...periodSpec },
          careUser,
          true
        );
        setLastAddPopup(null);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to add member to target.');
      } finally {
        setBusyId(null);
      }
    } else {
      const toAdd = lastMonthMembers.filter((r) => !targetsByMember[r.member.id]);
      if (toAdd.length === 0) {
        setLastAddPopup(null);
        return;
      }
      setLastBulkBusy(true);
      try {
        const existingIds = new Set(Object.values(targetsByMember).map((t) => t.id));
        await batchAddAttendanceTargets(
          monthKey,
          toAdd.map((r) => r.member),
          payload.note,
          payload.goal,
          careUser,
          existingIds,
          periodSpec
        );
        setLastAddPopup(null);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to add members to target.');
      } finally {
        setLastBulkBusy(false);
      }
    }
  };

  const handleUpdateTasks = async (
    row: AttendanceRowLite,
    target: AttendanceTargetEntry,
    nextTasks: TargetTaskItem[]
  ) => {
    if (!careUser) return;
    setErrorMsg(null);
    setBusyId(row.member.id);
    try {
      await saveAttendanceTarget(
        monthKey,
        row.member,
        {
          note: draftNotes[row.member.id] ?? target.note ?? '',
          goalWorship: target.goalWorship,
          tasks: nextTasks,
        },
        careUser,
        false
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update tasks.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveNote = async (row: AttendanceRowLite, target: AttendanceTargetEntry) => {
    if (!careUser) return;
    const nextNote = draftNotes[row.member.id] ?? target.note ?? '';
    if (nextNote.trim() === (target.note || '').trim()) return;
    setErrorMsg(null);
    setBusyId(row.member.id);
    try {
      await saveAttendanceTarget(
        monthKey,
        row.member,
        { note: nextNote, goalWorship: target.goalWorship },
        careUser,
        false
      );
      setDraftNotes((prev) => {
        const next = { ...prev };
        delete next[row.member.id];
        return next;
      });
      setSavedId(row.member.id);
      window.setTimeout(() => setSavedId((c) => (c === row.member.id ? null : c)), 1800);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to save note. Please check Firestore rules.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleGoalChange = async (
    row: AttendanceRowLite,
    target: AttendanceTargetEntry,
    nextGoal: number
  ) => {
    if (!careUser) return;
    setErrorMsg(null);
    setBusyId(row.member.id);
    try {
      await saveAttendanceTarget(
        monthKey,
        row.member,
        { note: draftNotes[row.member.id] ?? target.note ?? '', goalWorship: nextGoal },
        careUser,
        false
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update goal.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePeriodChange = async (
    row: AttendanceRowLite,
    target: AttendanceTargetEntry,
    next: { period: TargetPeriod; weekKey?: string; startDate?: string; endDate?: string }
  ) => {
    if (!careUser) return;
    setErrorMsg(null);
    setBusyId(row.member.id);
    try {
      await saveAttendanceTarget(
        monthKey,
        row.member,
        {
          note: draftNotes[row.member.id] ?? target.note ?? '',
          goalWorship: target.goalWorship,
          period: next.period,
          weekKey: next.weekKey ?? target.weekKey ?? '',
          startDate: next.startDate ?? target.startDate ?? '',
          endDate: next.endDate ?? target.endDate ?? '',
        },
        careUser,
        false
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update target period.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (member: Member) => {
    setErrorMsg(null);
    setBusyId(member.id);
    try {
      await removeAttendanceTarget(monthKey, member.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove target member.');
    } finally {
      setBusyId(null);
    }
  };

  const pickerCandidates = useMemo(() => {
    let list = rows;
    if (pickerWorshipFilter === '0w') list = list.filter((r) => r.stats.attendanceTotal === 0);
    if (pickerWorshipFilter === '1w') list = list.filter((r) => r.stats.attendanceTotal === 1);
    if (pickerWorshipFilter === '2w') list = list.filter((r) => r.stats.attendanceTotal === 2);
    if (pickerWorshipFilter === '3w') list = list.filter((r) => r.stats.attendanceTotal === 3);
    if (pickerWorshipFilter === '4w') list = list.filter((r) => r.stats.attendanceTotal >= 4);
    if (pickerSearch.trim()) {
      list = list.filter((r) => memberMatchesSearch(r.member, pickerSearch, fullHierarchy));
    }
    return list;
  }, [rows, pickerWorshipFilter, pickerSearch, fullHierarchy]);

  const togglePickerMember = (id: string) => {
    setPickerSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAddSelected = async () => {
    if (!careUser || pickerSelected.size === 0) return;
    setErrorMsg(null);
    setPickerSaving(true);
    try {
      const chosenMembers: Member[] = [];
      pickerSelected.forEach((id) => {
        const found = rowsByMemberId.get(id);
        if (found) chosenMembers.push(found.member);
      });
      const existingIds = new Set(Object.values(targetsByMember).map((t) => t.id));
      await batchAddAttendanceTargets(
        monthKey,
        chosenMembers,
        pickerNote,
        pickerGoal,
        careUser,
        existingIds,
        {
          period: pickerPeriod,
          weekKey: pickerPeriod === 'weekly' ? pickerWeekKey : '',
          startDate: pickerPeriod === 'selected_days' ? pickerStartDate : '',
          endDate: pickerPeriod === 'selected_days' ? pickerEndDate : '',
        }
      );
      setPickerSelected(new Set());
      setPickerNote('');
      setPickerSearch('');
      setPickerOpen(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not save Target members. Please check Firestore rules.'
      );
    } finally {
      setPickerSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Header & Actions */}
      <div className="care-card rounded-3xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-600 via-orange-600 to-rose-700 border border-amber-200 text-white flex items-center justify-center shadow-sm shrink-0">
              <Target className="w-5 h-5 text-amber-100" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-indigo-950">
                Attendance Target · {formatMonthTitle(monthKey)}
              </h3>
              <p className="text-[11px] font-bold text-slate-600">
                <strong className="text-amber-700">{targetRows.length}</strong> selected target
                member(s) ·{' '}
                <strong className="text-emerald-700">{goalAchievedCount}</strong> goal reached
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setPickerSelected(new Set());
              setPickerNote('');
              setPickerPeriod('weekly');
              setPickerWeekKey('W1');
              setPickerStartDate(`${monthKey}-01`);
              setPickerEndDate(`${monthKey}-01`);
              setPickerOpen(true);
            }}
            className="care-btn-primary px-4 py-2 rounded-xl text-xs font-extrabold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-4 h-4 text-amber-300" />
            Select Members
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search target member or note..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
            />
          </div>
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'has_note', label: 'Has Note' },
                { id: 'no_note', label: 'No Note' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setNoteFilter(f.id)}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold cursor-pointer ${
                  noteFilter === f.id
                    ? 'bg-indigo-950 border-amber-400 text-amber-100'
                    : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        {/* Cute Compact Last-Month Quick Focus Strip (For 1–4 Worship based on Last Month!) */}
        <div className="space-y-1.5 pt-2 border-t border-purple-100">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase tracking-wide text-violet-800">
              Last Month Base · Tap to View &amp; Add to Target
            </span>
            {lastMonthBucket && (
              <button
                type="button"
                onClick={() => setLastMonthBucket(null)}
                className="text-[10px] font-extrabold text-rose-700 hover:underline cursor-pointer"
              >
                Close list
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {FOCUS_BUCKETS.map((b) => {
              const count = lastMonthCounts[b.id];
              const isActive = lastMonthBucket === b.id;
              return (
                <button
                  key={`lm-${b.id}`}
                  type="button"
                  onClick={() => {
                    setLastMonthSearch('');
                    setLastMonthBucket((prev) => (prev === b.id ? null : b.id));
                  }}
                  className={`px-2.5 py-1.5 rounded-xl border text-left transition-all cursor-pointer inline-flex items-center gap-2 ${
                    isActive
                      ? `bg-gradient-to-r ${b.activeCls} shadow-sm scale-[1.02]`
                      : `bg-white hover:bg-amber-50/70 border-purple-200 border-l-[3px] ${b.borderCls}`
                  }`}
                >
                  <div className="leading-tight">
                    <div
                      className={`text-[10px] font-black whitespace-nowrap ${
                        isActive ? 'text-amber-50' : 'text-indigo-950'
                      }`}
                    >
                      {b.label}
                    </div>
                    <div
                      className={`text-[9px] font-bold ${
                        isActive ? 'text-white/80' : 'text-slate-400'
                      }`}
                    >
                      {pct(count, rows.length)}% · Last Month
                    </div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded-lg text-xs font-black tabular-nums ${
                      isActive ? 'bg-white/25 text-white' : 'bg-purple-100 text-indigo-950'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {activeLastMeta && (
            <div className="rounded-2xl border border-amber-300 bg-white overflow-hidden animate-pop">
              <div className="px-3 py-2 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 flex flex-wrap items-center justify-between gap-2">
                <span style={{ color: '#FFFFFF' }} className="text-[11px] font-black">
                  {activeLastMeta.label} · Last Month ({lastMonthMembers.length})
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <input
                    type="text"
                    value={lastMonthSearch}
                    onChange={(e) => setLastMonthSearch(e.target.value)}
                    placeholder="Search name..."
                    className="w-36 px-2.5 py-1 rounded-lg bg-white text-[11px] font-bold text-slate-800 outline-none border border-amber-300"
                  />
                  {lastMonthMembers.length > 0 && (
                    <button
                      type="button"
                      disabled={lastBulkBusy}
                      onClick={handleAddAllLastMonth}
                      className="px-2 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-indigo-950 text-[10px] font-black cursor-pointer disabled:opacity-50"
                    >
                      {lastBulkBusy ? 'Adding...' : 'Add All'}
                    </button>
                  )}
                </div>
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-purple-100 care-scroll">
                {lastMonthMembers.length === 0 ? (
                  <p className="py-5 text-center text-[11px] font-bold text-slate-500">
                    No members had {activeLastMeta.sublabel} last month.
                  </p>
                ) : (
                  lastMonthMembers.map((r, i) => {
                    const inTarget = Boolean(targetsByMember[r.member.id]);
                    const f = getMemberHierarchyFields(r.member, fullHierarchy);
                    const goalNum =
                      activeLastMeta.id === '1w'
                        ? 1
                        : activeLastMeta.id === '2w'
                        ? 2
                        : activeLastMeta.id === '3w'
                        ? 3
                        : 4;
                    return (
                      <div
                        key={`lmrow-${r.member.id}`}
                        className="px-3 py-1.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 hover:bg-amber-50/50"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className="min-w-[20px] h-5 px-1 rounded bg-purple-100 text-indigo-950 text-[10px] font-black tabular-nums flex items-center justify-center shrink-0">
                            {i + 1}
                          </span>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => emitOpenMemberProfile(r.member)}
                              className="text-xs font-extrabold text-indigo-950 hover:text-violet-700 hover:underline truncate block cursor-pointer"
                            >
                              {r.member.name}
                            </button>
                            <p className="text-[9px] font-bold text-slate-400 truncate">
                              {f.area} · {f.age} · G{stripPrefixNum(f.group)} · U
                              {stripPrefixNum(f.unit)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <MonthTrendPills
                            thisVal={r.stats.attendanceTotal}
                            lastVal={r.lastTotal}
                            twoVal={r.twoTotal}
                            threeVal={r.threeTotal}
                          />
                          <button
                            type="button"
                            disabled={busyId === r.member.id}
                            onClick={() => handleToggleTargetQuick(r, goalNum)}
                            className={`px-2 py-0.5 rounded-lg border text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                              inTarget
                                ? 'bg-amber-400 border-amber-500 text-indigo-950'
                                : 'bg-white border-violet-300 text-violet-800 hover:bg-violet-600 hover:text-white'
                            }`}
                          >
                            {inTarget ? <UserCheck className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                            {inTarget ? 'Added' : 'Target'}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        <TargetSummaryBar
          monthKey={monthKey}
          total={summaryProgress.total}
          reached={summaryProgress.reached}
          avgPct={summaryProgress.avgPct}
          weekCounts={periodCounts.weekCounts}
          selectedDaysCount={periodCounts.selectedDays}
          periodFilter={periodFilter}
          onPeriodFilterChange={setPeriodFilter}
          goalOptions={[
            { value: 1, label: '1W' },
            { value: 2, label: '2W' },
            { value: 3, label: '3W' },
            { value: 4, label: '4W' },
          ]}
          goalCounts={goalCounts}
          goalFilter={goalFilter}
          onGoalFilterChange={setGoalFilter}
        />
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

      {/* Selected Target Members & Notes */}
      {targetRows.length === 0 ? (
        <div className="care-card rounded-3xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-black text-indigo-950">No members in Target list yet</p>
            <p className="text-xs font-semibold text-slate-500">
              Click <strong>Select Members</strong> to pick members and add a care note, or add
              members straight from <strong>Focus (For 1–4 Worship)</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="care-btn-primary px-4 py-2 rounded-xl text-xs font-extrabold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-4 h-4 text-amber-300" />
            Select Members
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
          {targetRows.map(({ row, target, progress }, idx) => {
            const { member, stats } = row;
            const f = getMemberHierarchyFields(member, fullHierarchy);
            const noteVal = draftNotes[member.id] ?? target.note ?? '';
            const isDirty = noteVal.trim() !== (target.note || '').trim();
            const isBusy = busyId === member.id;
            const goal = target.goalWorship || 4;
            const reached = progress.reached;

            return (
              <div
                key={member.id}
                className={`care-card rounded-2xl p-3.5 border-l-4 space-y-2.5 ${
                  reached ? 'border-l-emerald-500' : 'border-l-amber-500'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="min-w-[24px] h-6 px-1 rounded-lg bg-amber-100 text-amber-950 text-[10px] font-black tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => emitOpenMemberProfile(member)}
                        className="font-black text-xs sm:text-sm text-indigo-950 hover:text-violet-700 hover:underline truncate block text-left cursor-pointer"
                      >
                        {member.name}
                      </button>
                      <p className="text-[10px] font-bold text-slate-500 truncate">
                        {f.area} · {f.age} · G{stripPrefixNum(f.group)} · U{stripPrefixNum(f.unit)}
                        {member.lifeNumber ? ` · ${formatLifeNumber(member.lifeNumber, careUser, member.id)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {member.phone && (
                      <a
                        href={`tel:${member.phone}`}
                        className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-700"
                        title={`Call ${member.phone}`}
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRemove(member)}
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 cursor-pointer disabled:opacity-50"
                      title="Remove from Target list"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Target Period Selector (Monthly / Weekly / Selected Days) & Progress Bar */}
                <div className="bg-purple-50/60 border border-purple-100 rounded-xl px-2.5 py-2 space-y-2">
                  <TargetProgressBar
                    achieved={progress.achieved}
                    goal={progress.goal}
                    pct={progress.pct}
                    reached={progress.reached}
                    unitLabel="W"
                    periodLabel={progress.periodLabel}
                  />

                  <TargetPeriodSelector
                    monthKey={monthKey}
                    period={target.period || 'monthly'}
                    weekKey={target.weekKey || 'W1'}
                    startDate={target.startDate || ''}
                    endDate={target.endDate || ''}
                    disabled={isBusy}
                    onChange={(next) => handlePeriodChange(row, target, next)}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-purple-100">
                    <MonthTrendPills
                      thisVal={stats.attendanceTotal}
                      lastVal={row.lastTotal}
                      twoVal={row.twoTotal}
                      threeVal={row.threeTotal}
                    />
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-extrabold uppercase text-slate-500">
                        Goal:
                      </span>
                      {[1, 2, 3, 4].map((g) => (
                        <button
                          key={g}
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleGoalChange(row, target, g)}
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-black border cursor-pointer ${
                            goal === g
                              ? 'bg-indigo-950 border-amber-400 text-amber-200'
                              : 'bg-white border-purple-200 text-slate-600 hover:border-amber-400'
                          }`}
                        >
                          {g}W
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <TargetTasksSection
                  member={member}
                  monthKey={monthKey}
                  targetWeekKey={target.weekKey}
                  tasks={target.tasks || []}
                  existingRecord={recordsByMember[member.id]}
                  fullHierarchy={fullHierarchy}
                  careUser={careUser}
                  disabled={isBusy}
                  onUpdateTasks={(nextTasks) => handleUpdateTasks(row, target, nextTasks)}
                />

                {/* Note Editor */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-extrabold uppercase text-amber-800 inline-flex items-center gap-1">
                      <StickyNote className="w-3 h-3" />
                      Note
                    </label>
                    {savedId === member.id && (
                      <span className="text-[10px] font-extrabold text-emerald-700 inline-flex items-center gap-0.5">
                        <Check className="w-3 h-3" />
                        Saved
                      </span>
                    )}
                    {!isDirty && savedId !== member.id && target.updatedByName && (
                      <span className="text-[9px] font-bold text-slate-400 truncate max-w-[160px]">
                        by {target.updatedByName}
                      </span>
                    )}
                  </div>
                  <div className="flex items-start gap-1.5">
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={noteVal}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({ ...prev, [member.id]: e.target.value }))
                      }
                      onBlur={() => {
                        if (isDirty) void handleSaveNote(row, target);
                      }}
                      placeholder="Write follow-up note, prayer point, or plan..."
                      className="flex-1 px-2.5 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-semibold text-slate-800 outline-none focus:border-amber-500 resize-none"
                    />
                    <button
                      type="button"
                      disabled={!isDirty || isBusy}
                      onClick={() => handleSaveNote(row, target)}
                      className={`px-2.5 py-2 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                        isDirty
                          ? 'bg-emerald-600 border-emerald-700 text-white hover:bg-emerald-700'
                          : 'bg-slate-100 border-slate-200 text-slate-500'
                      }`}
                      title="Save note"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Multi-Select Member Picker Modal */}
      {pickerOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[10150] bg-indigo-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPickerOpen(false);
            }}
          >
            <div className="w-full max-w-2xl rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden flex flex-col max-h-[88vh] animate-pop">
              <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <UserPlus className="w-5 h-5 text-amber-300 shrink-0" />
                  <h3 className="text-sm sm:text-base font-black truncate" style={{ color: '#FFFFFF' }}>
                    Select Members for Target ({formatMonthTitle(monthKey)})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="p-1.5 rounded-xl bg-white/15 text-white cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Filters, Goal & Note */}
              <div className="p-3 bg-purple-50 border-b border-purple-200 space-y-2.5 shrink-0">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[160px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      placeholder="Search name, Life No, phone..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-purple-300 text-xs font-bold outline-none focus:border-amber-500"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {(['all', '0w', '1w', '2w', '3w', '4w'] as const).map((wf) => (
                      <button
                        key={wf}
                        type="button"
                        onClick={() => setPickerWorshipFilter(wf)}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-black uppercase cursor-pointer ${
                          pickerWorshipFilter === wf
                            ? 'bg-indigo-950 border-amber-400 text-amber-200'
                            : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                        }`}
                      >
                        {wf === 'all' ? 'All' : wf === '4w' ? '4W+' : wf}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-white/80 border border-purple-200 rounded-xl p-2 space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-indigo-900 block">
                    Target Period (W1–W5 / Selected Days)
                  </label>
                  <TargetPeriodSelector
                    monthKey={monthKey}
                    period={pickerPeriod}
                    weekKey={pickerWeekKey}
                    startDate={pickerStartDate}
                    endDate={pickerEndDate}
                    compact={false}
                    onChange={(next) => {
                      setPickerPeriod(next.period);
                      if (next.weekKey) setPickerWeekKey(next.weekKey);
                      if (next.startDate !== undefined) setPickerStartDate(next.startDate);
                      if (next.endDate !== undefined) setPickerEndDate(next.endDate);
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label className="text-[10px] font-extrabold uppercase text-indigo-900">
                      Goal Worship
                    </label>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4].map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setPickerGoal(g)}
                          className={`flex-1 py-1.5 rounded-lg border text-xs font-black cursor-pointer ${
                            pickerGoal === g
                              ? 'bg-amber-400 border-amber-500 text-indigo-950'
                              : 'bg-white border-purple-200 text-slate-600'
                          }`}
                        >
                          {g}W
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-[10px] font-extrabold uppercase text-amber-800">
                      Initial Note (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={1000}
                      value={pickerNote}
                      onChange={(e) => setPickerNote(e.target.value)}
                      placeholder="e.g. Call before Saturday worship..."
                      className="w-full px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-semibold outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-extrabold text-slate-600">
                  <span>
                    Showing {pickerCandidates.length} member(s) · Selected:{' '}
                    <strong className="text-violet-700">{pickerSelected.size}</strong>
                    <span className="ml-2 text-[10px] font-bold text-slate-400">
                      (T: This · L: Last · 2M · 3M)
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPickerSelected(new Set(pickerCandidates.map((c) => c.member.id)));
                      }}
                      className="text-violet-700 hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickerSelected(new Set())}
                      className="text-rose-700 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              </div>

              {/* Scrollable Member Checklist */}
              <div className="flex-1 overflow-y-auto divide-y divide-purple-100 care-scroll">
                {pickerCandidates.length === 0 ? (
                  <p className="py-10 text-center text-xs font-bold text-slate-500">
                    No members match your filter.
                  </p>
                ) : (
                  pickerCandidates.map((row) => {
                    const { member, stats } = row;
                    const checked = pickerSelected.has(member.id);
                    const already = Boolean(targetsByMember[member.id]);
                    const f = getMemberHierarchyFields(member, fullHierarchy);
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => togglePickerMember(member.id)}
                        className={`w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                          checked ? 'bg-amber-50' : 'hover:bg-purple-50/50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-violet-700 border-violet-800 text-white'
                                : 'bg-white border-purple-300'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-indigo-950 truncate flex items-center gap-1.5">
                              <span className="truncate">{member.name}</span>
                              {already && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-400 text-amber-900 text-[9px] font-black shrink-0">
                                  In Target
                                </span>
                              )}
                            </p>
                            <p className="text-[10px] font-bold text-slate-500 truncate">
                              {f.area} · {f.age} · G{stripPrefixNum(f.group)} · U
                              {stripPrefixNum(f.unit)}
                              {member.lifeNumber ? ` · ${formatLifeNumber(member.lifeNumber, careUser, member.id)}` : ''}
                            </p>
                          </div>
                        </div>
                        <MonthTrendPills
                          thisVal={stats.attendanceTotal}
                          lastVal={row.lastTotal}
                          twoVal={row.twoTotal}
                          threeVal={row.threeTotal}
                        />
                      </button>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div className="px-4 py-3 bg-white border-t border-purple-200 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="px-4 py-2 rounded-xl border border-purple-200 text-xs font-extrabold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pickerSelected.size === 0 || pickerSaving}
                  onClick={handleAddSelected}
                  className="care-btn-primary px-5 py-2 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
                >
                  {pickerSaving
                    ? 'Saving...'
                    : `Add Selected (${pickerSelected.size}) to Target`}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {lastAddPopup && (
        <AddToTargetModal
          key={`${lastAddPopup.mode}-${lastAddPopup.member?.id || 'bulk'}`}
          open={true}
          title={lastAddPopup.title}
          monthKey={monthKey}
          goalLabel="Goal Worship"
          goalOptions={[
            { value: 1, label: '1W' },
            { value: 2, label: '2W' },
            { value: 3, label: '3W' },
            { value: 4, label: '4W' },
          ]}
          defaultGoal={lastAddPopup.defaultGoal}
          saving={lastBulkBusy || Boolean(lastAddPopup.member && busyId === lastAddPopup.member.id)}
          onConfirm={handleConfirmLastAddPopup}
          onClose={() => setLastAddPopup(null)}
        />
      )}
    </div>
  );
};
