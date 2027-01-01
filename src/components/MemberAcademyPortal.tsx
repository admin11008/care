import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import { saveAcademySlot } from '../services/careService';
import type {
  AcademySlotData,
  AcademySlotKey,
  AcademySubjectSlots,
  CustomStudySubjectDef,
  Member,
} from '../types/care';
import {
  ELOHIM_SECTIONS,
  PREACHING_ACADEMY_SECTIONS,
  type AcademySectionDef,
} from '../utils/academies';
import { MemberAvatar } from './MemberAvatar';
import { computeListenerStats } from './AcademyListenersPanel';
import {
  ACADEMY_ROLE_DEFS,
  resolveRosterMembers,
  useAcademyRoleRoster,
  type AcademyRoleKey,
} from './AcademyRolesModal';
import {
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  GraduationCap,
  Headphones,
  Lock,
  LogOut,
  Moon,
  Plus,
  Save,
  Search,
  Shield,
  Sun,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

interface MemberAcademyPortalProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onInstallClick?: () => void;
}

type EditableMemberSlotKey = 'm1' | 'm2' | 'm3';

const MEMBER_SLOTS: {
  key: EditableMemberSlotKey;
  label: string;
  short: string;
  checkedCls: string;
  emptyCls: string;
  badgeCls: string;
}[] = [
  {
    key: 'm1',
    label: 'Member 1',
    short: 'M1',
    checkedCls: 'bg-pink-50/90 border-pink-400 text-pink-950',
    emptyCls: 'bg-white border-dashed border-pink-300 text-pink-800 hover:bg-pink-50/50',
    badgeCls: 'bg-pink-600 text-white',
  },
  {
    key: 'm2',
    label: 'Member 2',
    short: 'M2',
    checkedCls: 'bg-violet-50/90 border-violet-400 text-violet-950',
    emptyCls: 'bg-white border-dashed border-violet-300 text-violet-800 hover:bg-violet-50/50',
    badgeCls: 'bg-violet-600 text-white',
  },
  {
    key: 'm3',
    label: 'Member 3',
    short: 'M3',
    checkedCls: 'bg-sky-50/90 border-sky-400 text-sky-950',
    emptyCls: 'bg-white border-dashed border-sky-300 text-sky-800 hover:bg-sky-50/50',
    badgeCls: 'bg-sky-600 text-white',
  },
];

const SIGNER_SLOTS: {
  key: Exclude<AcademySlotKey, EditableMemberSlotKey>;
  label: string;
  short: string;
  checkedCls: string;
}[] = [
  {
    key: 'teacher',
    label: 'Teacher',
    short: 'TCH',
    checkedCls: 'bg-cyan-50 border-cyan-500 text-cyan-950',
  },
  {
    key: 'leader',
    label: 'Leader',
    short: 'LDR',
    checkedCls: 'bg-indigo-50 border-indigo-500 text-indigo-950',
  },
  {
    key: 'sj',
    label: 'Saengdo / Jibsanim',
    short: 'S/J',
    checkedCls: 'bg-amber-50 border-amber-500 text-amber-950',
  },
  {
    key: 'ov',
    label: 'Overseer',
    short: 'OV',
    checkedCls: 'bg-emerald-50 border-emerald-500 text-emerald-950',
  },
];

const ALL_SLOT_KEYS: AcademySlotKey[] = ['m1', 'm2', 'm3', 'teacher', 'leader', 'sj', 'ov'];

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
  let totalChecks = 0;
  let totalSlots = 0;

  const perSection = sections.map((sec) => {
    let secChecks = 0;
    let secCompleted = 0;
    const secSlots = sec.items.length * ALL_SLOT_KEYS.length;
    sec.items.forEach((item) => {
      const slots = data?.[item.key];
      let itemChecks = 0;
      ALL_SLOT_KEYS.forEach((k) => {
        if (slots?.[k]?.checked) itemChecks += 1;
      });
      secChecks += itemChecks;
      if (itemChecks === ALL_SLOT_KEYS.length) secCompleted += 1;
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

interface EditingSlotTarget {
  academy: 'elohim' | 'preachingAcademy';
  itemKey: string;
  itemLabel: string;
  slotKey: EditableMemberSlotKey;
  slotLabel: string;
  currentData?: AcademySlotData;
}

type MemberPortalTab = 'elohim' | 'preachingAcademy' | 'listener';

export const MemberAcademyPortal: React.FC<MemberAcademyPortalProps> = ({
  theme,
  onToggleTheme,
  onInstallClick,
}) => {
  const { careUser, fullHierarchy, academiesByMember, dataLoading, logout } = useCare();
  const [activeTab, setActiveTab] = useState<MemberPortalTab>(() => {
    try {
      const saved = localStorage.getItem('care_member_academy_tab');
      if (saved === 'elohim' || saved === 'preachingAcademy' || saved === 'listener') return saved;
    } catch {}
    return 'elohim';
  });
  const [listenerAcademy, setListenerAcademy] = useState<'elohim' | 'preachingAcademy'>('elohim');
  const [listenerSectionId, setListenerSectionId] = useState<string>('all');
  const [listenerSearch, setListenerSearch] = useState('');
  const [selectedSectionId, setSelectedSectionId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'in_progress' | 'not_started'>('all');
  const [search, setSearch] = useState('');
  const [customSubjects, setCustomSubjects] = useState<CustomStudySubjectDef[]>([]);

  // Bottom-sheet / modal state for viewing Teacher / Leader / S/J / Overseer lists
  const academyRoster = useAcademyRoleRoster(Boolean(careUser));
  const [rolesSheetRole, setRolesSheetRole] = useState<AcademyRoleKey | null>(null);

  // Bottom-sheet / modal state for editing Member 1 - 3 slots
  const [editingSlot, setEditingSlot] = useState<EditingSlotTarget | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickedMember, setPickedMember] = useState<Member | null>(null);
  const [savingSlot, setSavingSlot] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const pickerInputRef = useRef<HTMLInputElement | null>(null);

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

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 2400);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  const linkedMemberId = careUser?.linkedMemberId || '';
  const member = useMemo(
    () => fullHierarchy.members.find((m) => m.id === linkedMemberId) || null,
    [fullHierarchy.members, linkedMemberId]
  );
  const academyRecord = linkedMemberId ? academiesByMember[linkedMemberId] : undefined;

  // Candidate members in same Main Zion for M1-M3 search (names only shown in picker!)
  const candidateMembers = useMemo(() => {
    const list = fullHierarchy.members.filter(
      (m) => !m.deleted && (!member?.projectId || m.projectId === member.projectId)
    );
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [fullHierarchy.members, member?.projectId]);

  const rosterByRole = useMemo(() => {
    return {
      teacherMemberIds: resolveRosterMembers(academyRoster.teacherMemberIds, candidateMembers),
      leaderMemberIds: resolveRosterMembers(academyRoster.leaderMemberIds, candidateMembers),
      sjMemberIds: resolveRosterMembers(academyRoster.sjMemberIds, candidateMembers),
      ovMemberIds: resolveRosterMembers(academyRoster.ovMemberIds, candidateMembers),
    };
  }, [academyRoster, candidateMembers]);

  const filteredCandidates = useMemo(() => {
    if (!editingSlot) return [];
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return candidateMembers.slice(0, 80);
    return candidateMembers
      .filter((m) => m.name.toLowerCase().includes(q))
      .slice(0, 80);
  }, [editingSlot, pickerQuery, candidateMembers]);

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

  const activeAcademy: 'elohim' | 'preachingAcademy' =
    activeTab === 'preachingAcademy' ? 'preachingAcademy' : 'elohim';
  const activeSections = activeAcademy === 'elohim' ? elohimSections : preachingSections;
  const activeData = activeAcademy === 'elohim' ? academyRecord?.elohim : academyRecord?.preachingAcademy;
  const activeProgress = activeAcademy === 'elohim' ? elohimProgress : preachingProgress;

  // Own Listener Status (both Elohim Academy & Preaching Academy)
  const elohimListenerRow = useMemo(() => {
    if (!member) return null;
    const stats = computeListenerStats(
      'elohim',
      [member],
      candidateMembers,
      academiesByMember,
      elohimSections
    );
    return stats.rows[0] || null;
  }, [member, candidateMembers, academiesByMember, elohimSections]);

  const preachingListenerRow = useMemo(() => {
    if (!member) return null;
    const stats = computeListenerStats(
      'preachingAcademy',
      [member],
      candidateMembers,
      academiesByMember,
      preachingSections
    );
    return stats.rows[0] || null;
  }, [member, candidateMembers, academiesByMember, preachingSections]);

  const totalCombinedListens =
    (elohimListenerRow?.totalListens || 0) + (preachingListenerRow?.totalListens || 0);

  const activeListenerRow =
    listenerAcademy === 'elohim' ? elohimListenerRow : preachingListenerRow;
  const activeListenerSections =
    listenerAcademy === 'elohim' ? elohimSections : preachingSections;

  const filteredListenerLogs = useMemo(() => {
    if (!activeListenerRow) return [];
    const q = listenerSearch.trim().toLowerCase();
    return activeListenerRow.logs.filter((log) => {
      if (listenerSectionId !== 'all' && log.secId !== listenerSectionId) return false;
      if (
        q &&
        !log.presenter.name.toLowerCase().includes(q) &&
        !log.itemLabel.toLowerCase().includes(q) &&
        !log.secLabel.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeListenerRow, listenerSectionId, listenerSearch]);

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
          ALL_SLOT_KEYS.forEach((k) => {
            if (slots?.[k]?.checked) checkedCount += 1;
          });
          if (statusFilter === 'completed') return checkedCount === ALL_SLOT_KEYS.length;
          if (statusFilter === 'in_progress') return checkedCount > 0 && checkedCount < ALL_SLOT_KEYS.length;
          if (statusFilter === 'not_started') return checkedCount === 0;
          return true;
        });
        return { ...sec, items };
      })
      .filter((sec) => sec.items.length > 0);
  }, [activeSections, activeData, selectedSectionId, statusFilter, search]);

  const handleSwitchTab = (next: MemberPortalTab) => {
    setActiveTab(next);
    if (next !== 'listener') setSelectedSectionId('all');
    try {
      localStorage.setItem('care_member_academy_tab', next);
    } catch {}
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openSlotPicker = (target: EditingSlotTarget) => {
    setEditingSlot(target);
    setSaveError(null);
    const existingName = target.currentData?.name || '';
    setPickerQuery('');
    const matched = existingName
      ? candidateMembers.find((m) => m.name.toLowerCase() === existingName.toLowerCase()) || null
      : null;
    setPickedMember(matched);
    window.setTimeout(() => {
      pickerInputRef.current?.focus();
    }, 80);
  };

  const closeSlotPicker = () => {
    if (savingSlot) return;
    setEditingSlot(null);
    setPickedMember(null);
    setPickerQuery('');
    setSaveError(null);
  };

  const handleSaveSlot = async () => {
    if (!editingSlot || !careUser || !member || !pickedMember || savingSlot) return;
    setSavingSlot(true);
    setSaveError(null);
    try {
      await saveAcademySlot(
        editingSlot.academy,
        member,
        editingSlot.itemKey,
        editingSlot.slotKey,
        {
          name: pickedMember.name,
          checked: true,
          checkedAt: Date.now(),
        },
        careUser,
        displayName
      );
      setToastMsg(`Saved ${editingSlot.slotLabel}: ${pickedMember.name}`);
      setEditingSlot(null);
      setPickedMember(null);
      setPickerQuery('');
    } catch (err) {
      console.error('Failed to save member academy slot:', err);
      setSaveError('Could not save. Please check your connection and try again.');
    } finally {
      setSavingSlot(false);
    }
  };

  const handleClearSlot = async () => {
    if (!editingSlot || !careUser || !member || savingSlot) return;
    setSavingSlot(true);
    setSaveError(null);
    try {
      await saveAcademySlot(
        editingSlot.academy,
        member,
        editingSlot.itemKey,
        editingSlot.slotKey,
        {
          name: '',
          checked: false,
          checkedAt: null,
        },
        careUser,
        displayName
      );
      setToastMsg(`Cleared ${editingSlot.slotLabel}`);
      setEditingSlot(null);
      setPickedMember(null);
      setPickerQuery('');
    } catch (err) {
      console.error('Failed to clear member academy slot:', err);
      setSaveError('Could not clear. Please try again.');
    } finally {
      setSavingSlot(false);
    }
  };

  const isElohim = activeTab === 'elohim';
  const isPreaching = activeTab === 'preachingAcademy';
  const isListener = activeTab === 'listener';

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      {/* Compact Royal Header */}
      <header className="relative z-30 care-header">
        <div className="w-full max-w-5xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/care-icon.svg?v=3"
              alt="Care"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl shadow-md border-2 border-amber-400/70 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-base sm:text-xl font-black care-gradient-text leading-none tracking-wider">
                  CARE
                </h1>
                <span className="px-1.5 py-0.5 rounded-md bg-teal-100 border border-teal-400 text-teal-900 text-[9px] font-black uppercase">
                  Member
                </span>
              </div>
              <p className="text-[11px] font-extrabold text-indigo-950 truncate mt-0.5">
                {displayName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              className="w-9 h-9 rounded-xl care-icon-btn flex items-center justify-center cursor-pointer"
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
                className="care-btn-primary px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
                title="Install Care App"
              >
                <Download className="w-3.5 h-3.5 text-amber-300" />
                <span className="hidden sm:inline">Install</span>
              </button>
            )}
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

        {/* Desktop & Tablet Tab Navigation */}
        <div className="hidden lg:block care-header-nav">
          <div className="w-full max-w-5xl mx-auto px-6 py-2 flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSwitchTab('elohim')}
              className={`px-4 py-2 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
                isElohim
                  ? 'bg-gradient-to-r from-indigo-950 via-purple-900 to-pink-800 border border-amber-400/70 text-amber-50 shadow-md'
                  : 'text-indigo-950 border border-amber-400/50 bg-white/85 hover:border-amber-600'
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              Elohim Academy
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                  isElohim ? 'bg-amber-400 text-indigo-950' : 'bg-purple-100 text-purple-900'
                }`}
              >
                {elohimProgress.pct}%
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchTab('preachingAcademy')}
              className={`px-4 py-2 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
                isPreaching
                  ? 'bg-gradient-to-r from-teal-900 via-emerald-800 to-sky-900 border border-amber-400/70 text-amber-50 shadow-md'
                  : 'text-indigo-950 border border-amber-400/50 bg-white/85 hover:border-amber-600'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              Preaching Academy
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                  isPreaching ? 'bg-amber-400 text-indigo-950' : 'bg-teal-100 text-teal-900'
                }`}
              >
                {preachingProgress.pct}%
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchTab('listener')}
              className={`px-4 py-2 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
                isListener
                  ? 'bg-gradient-to-r from-amber-700 via-rose-800 to-purple-950 border border-amber-400/70 text-amber-50 shadow-md'
                  : 'text-indigo-950 border border-amber-400/50 bg-white/85 hover:border-amber-600'
              }`}
            >
              <Headphones className="w-4 h-4" />
              Listener Status
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                  isListener ? 'bg-amber-400 text-indigo-950' : 'bg-amber-100 text-amber-900'
                }`}
              >
                {totalCombinedListens}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Live Save Toast */}
      {toastMsg && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[10250] px-4 py-2 rounded-2xl bg-emerald-700 text-white text-xs font-extrabold shadow-xl flex items-center gap-2 animate-pop">
          <CheckCircle2 className="w-4 h-4 text-emerald-200" />
          {toastMsg}
        </div>
      )}

      <main className="w-full max-w-5xl mx-auto px-3 sm:px-6 pt-3 space-y-3">
        {isListener ? (
          /* ================= LISTENER STATUS TAB ================= */
          <div className="space-y-3">
            {/* Listener Hero Card + Academy Switcher */}
            <div className="care-card rounded-3xl p-4 border-2 border-amber-300/80 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <MemberAvatar name={displayName} photo={member?.photo} size="md" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Headphones className="w-4 h-4 text-amber-700 shrink-0" />
                      <h2 className="text-sm sm:text-base font-black text-indigo-950 truncate">
                        My Listener Status
                      </h2>
                    </div>
                    <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                      Subjects you listened to as M1 / M2 / M3
                    </p>
                  </div>
                </div>
                <div className="px-3 py-1.5 rounded-2xl bg-amber-100 text-amber-950 text-center shrink-0">
                  <p className="text-lg sm:text-xl font-black leading-none tabular-nums">
                    {totalCombinedListens}
                  </p>
                  <p className="text-[9px] font-extrabold uppercase tracking-wider mt-0.5">
                    Total Listens
                  </p>
                </div>
              </div>

              {/* Switch between Elohim & Preaching Listener Stats */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setListenerAcademy('elohim');
                    setListenerSectionId('all');
                  }}
                  className={`py-2 px-3 rounded-2xl text-xs font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    listenerAcademy === 'elohim'
                      ? 'bg-gradient-to-r from-indigo-950 via-purple-900 to-pink-800 text-amber-50 border-amber-400 shadow-sm'
                      : 'bg-white border-purple-200 text-indigo-950'
                  }`}
                >
                  <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Elohim</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                      listenerAcademy === 'elohim'
                        ? 'bg-amber-400 text-indigo-950'
                        : 'bg-purple-100 text-purple-900'
                    }`}
                  >
                    {elohimListenerRow?.totalListens || 0}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setListenerAcademy('preachingAcademy');
                    setListenerSectionId('all');
                  }}
                  className={`py-2 px-3 rounded-2xl text-xs font-extrabold border flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    listenerAcademy === 'preachingAcademy'
                      ? 'bg-gradient-to-r from-teal-900 via-emerald-800 to-sky-900 text-amber-50 border-amber-400 shadow-sm'
                      : 'bg-white border-teal-200 text-indigo-950'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Preaching</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                      listenerAcademy === 'preachingAcademy'
                        ? 'bg-amber-400 text-indigo-950'
                        : 'bg-teal-100 text-teal-900'
                    }`}
                  >
                    {preachingListenerRow?.totalListens || 0}
                  </span>
                </button>
              </div>
            </div>

            {/* 4-Tile KPI Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="care-card rounded-2xl p-3 space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  Listens ({listenerAcademy === 'elohim' ? 'Elohim' : 'P.Acad'})
                </p>
                <p className="text-xl font-black text-indigo-950 tabular-nums">
                  {activeListenerRow?.totalListens || 0}
                </p>
                <div className="flex items-center gap-1 text-[10px] font-extrabold">
                  <span className="px-1.5 py-0.5 rounded bg-pink-100 text-pink-900">
                    M1: {activeListenerRow?.m1Count || 0}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-900">
                    M2: {activeListenerRow?.m2Count || 0}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900">
                    M3: {activeListenerRow?.m3Count || 0}
                  </span>
                </div>
              </div>

              <div className="care-card rounded-2xl p-3 space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  Unique Subjects
                </p>
                <p className="text-xl font-black text-emerald-700 tabular-nums">
                  {activeListenerRow?.uniqueSubjects || 0}
                  <span className="text-xs font-bold text-slate-400">
                    /{activeListenerRow?.totalSubjects || 0}
                  </span>
                </p>
                <div className="h-1.5 w-full rounded-full bg-emerald-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all"
                    style={{ width: `${activeListenerRow?.pct || 0}%` }}
                  />
                </div>
              </div>

              <div className="care-card rounded-2xl p-3 space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  Presenters
                </p>
                <p className="text-xl font-black text-purple-800 tabular-nums flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-purple-600" />
                  {activeListenerRow?.presentersCount || 0}
                </p>
                <p className="text-[10px] font-bold text-slate-500">Members listened to</p>
              </div>

              <div className="care-card rounded-2xl p-3 space-y-1">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  Last Listened
                </p>
                <p className="text-xs font-black text-indigo-950 truncate">
                  {activeListenerRow?.lastLog
                    ? formatStamp(activeListenerRow.lastLog.checkedAt)
                    : 'Not yet'}
                </p>
                <p className="text-[10px] font-bold text-slate-500 truncate">
                  {activeListenerRow?.lastLog?.presenter.name || '—'}
                </p>
              </div>
            </div>

            {/* Section Filter Strip + Search */}
            <div className="care-card rounded-2xl p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  onClick={() => setListenerSectionId('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border shrink-0 transition-all cursor-pointer ${
                    listenerSectionId === 'all'
                      ? 'bg-indigo-950 text-amber-200 border-amber-400 shadow-xs'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  All ({activeListenerRow?.totalListens || 0})
                </button>
                {activeListenerSections.map((sec) => {
                  const uniqueCnt = activeListenerRow?.secUnique[sec.id] || 0;
                  const isSel = listenerSectionId === sec.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setListenerSectionId(sec.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border shrink-0 transition-all cursor-pointer flex items-center gap-1.5 ${
                        isSel
                          ? listenerAcademy === 'elohim'
                            ? 'bg-purple-700 text-white border-purple-800 shadow-xs'
                            : 'bg-teal-700 text-white border-teal-800 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      <span>{sec.shortLabel}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none tabular-nums ${
                          isSel
                            ? 'bg-white/20 text-white'
                            : uniqueCnt > 0
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {uniqueCnt}/{sec.items.length}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={listenerSearch}
                  onChange={(e) => setListenerSearch(e.target.value)}
                  placeholder="Search presenter or subject..."
                  className="w-full pl-9 pr-8 py-2 rounded-xl bg-white border border-purple-200/80 focus:border-purple-500 outline-none text-xs font-semibold text-indigo-950"
                />
                {listenerSearch && (
                  <button
                    type="button"
                    onClick={() => setListenerSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Chronological Listening Log */}
            {filteredListenerLogs.length === 0 ? (
              <div className="care-card rounded-3xl p-8 text-center space-y-2">
                <Headphones className="w-8 h-8 text-amber-500 mx-auto" />
                <p className="text-sm font-extrabold text-indigo-950">No listening records yet</p>
                <p className="text-xs font-medium text-slate-500">
                  When another member selects your name in M1, M2, or M3, it will appear here automatically.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {filteredListenerLogs.map((log) => (
                  <div
                    key={log.id}
                    className="care-card rounded-2xl p-3 sm:p-3.5 flex items-start justify-between gap-2.5"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <MemberAvatar
                        name={log.presenter.name}
                        photo={log.presenter.photo}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-black text-indigo-950 truncate">
                            {log.presenter.name}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-black border ${
                              log.slotKey === 'm1'
                                ? 'bg-pink-100 border-pink-300 text-pink-900'
                                : log.slotKey === 'm2'
                                ? 'bg-violet-100 border-violet-300 text-violet-900'
                                : 'bg-sky-100 border-sky-300 text-sky-900'
                            }`}
                          >
                            {log.slotShort}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[9.5px] font-extrabold">
                            {log.secShort}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-slate-700 mt-0.5 leading-snug">
                          {log.itemLabel}
                        </p>
                        {log.checkedAt > 0 && (
                          <p className="text-[10px] font-semibold text-slate-400 mt-0.5 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatStamp(log.checkedAt)}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
        {/* Compact Active Academy Banner + Progress */}
        <div
          className={`care-card rounded-3xl p-4 border-2 ${
            isElohim ? 'border-purple-300/80' : 'border-teal-300/80'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <MemberAvatar name={displayName} photo={member?.photo} size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {isElohim ? (
                    <GraduationCap className="w-4 h-4 text-purple-700 shrink-0" />
                  ) : (
                    <BookOpen className="w-4 h-4 text-teal-700 shrink-0" />
                  )}
                  <h2 className="text-sm sm:text-base font-black text-indigo-950 truncate">
                    {isElohim ? 'Elohim Academy' : 'Preaching Academy'}
                  </h2>
                </div>
                <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                  Done:{' '}
                  <strong className="text-emerald-700 tabular-nums">
                    {activeProgress.completedItems}/{activeProgress.totalItems}
                  </strong>{' '}
                  · Stamps:{' '}
                  <strong className="text-indigo-950 tabular-nums">
                    {activeProgress.totalChecks}/{activeProgress.totalSlots}
                  </strong>
                </p>
              </div>
            </div>
            <div
              className={`px-3 py-1.5 rounded-2xl text-lg sm:text-xl font-black tabular-nums shrink-0 ${
                isElohim
                  ? 'bg-purple-100 text-purple-900'
                  : 'bg-teal-100 text-teal-900'
              }`}
            >
              {activeProgress.pct}%
            </div>
          </div>

          <div
            className={`mt-3 h-2.5 w-full rounded-full overflow-hidden ${
              isElohim ? 'bg-purple-100' : 'bg-teal-100'
            }`}
          >
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isElohim
                  ? 'bg-gradient-to-r from-indigo-700 via-purple-600 to-pink-500'
                  : 'bg-gradient-to-r from-teal-600 via-emerald-500 to-sky-500'
              }`}
              style={{ width: `${activeProgress.pct}%` }}
            />
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-bold text-slate-500">
            <span className="inline-flex items-center gap-1 text-pink-700">
              <Edit3 className="w-3 h-3" />
              Tap M1, M2, or M3 on any subject to search &amp; save
            </span>
            {academyRecord?.updatedAt && (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {formatStamp(academyRecord.updatedAt)}
              </span>
            )}
          </div>
        </div>

        {/* Academy Signers Directory Strip (Teacher, Leader, S/J, Overseer) */}
        <div className="care-card rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black text-indigo-950 flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-amber-600" />
              Academy Signers List
            </span>
            <span className="text-[10px] font-bold text-slate-500">Tap role to view names</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {ACADEMY_ROLE_DEFS.map((def) => {
              const Icon = def.icon;
              const count = rosterByRole[def.key].length;
              return (
                <button
                  key={def.key}
                  type="button"
                  onClick={() => setRolesSheetRole(def.key)}
                  className={`px-2.5 py-2 rounded-xl border text-left flex items-center justify-between gap-1.5 transition-all active:scale-[0.98] cursor-pointer ${def.badgeCls}`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-[11px] font-extrabold truncate">{def.label}</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded-full bg-white/80 text-[10px] font-black tabular-nums shrink-0">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Sticky-friendly Horizontal Level / Book Strip + Compact Filter */}
        <div className="care-card rounded-2xl p-3 space-y-2.5">
          {/* Single-row horizontal scroll pills — super comfy on phones */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedSectionId('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border shrink-0 transition-all cursor-pointer ${
                selectedSectionId === 'all'
                  ? 'bg-indigo-950 text-amber-200 border-amber-400 shadow-xs'
                  : 'bg-white border-slate-200 text-slate-700'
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
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border shrink-0 transition-all cursor-pointer flex items-center gap-1.5 ${
                    isSelected
                      ? isElohim
                        ? 'bg-purple-700 text-white border-purple-800 shadow-xs'
                        : 'bg-teal-700 text-white border-teal-800 shadow-xs'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  <span>{sec.shortLabel}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none tabular-nums ${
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

          {/* Search + Status Pills */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search subject..."
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-white border border-purple-200/80 focus:border-purple-500 outline-none text-xs font-semibold text-indigo-950"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'completed', label: 'Done' },
                  { id: 'in_progress', label: 'In Progress' },
                  { id: 'not_started', label: 'Pending' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold border shrink-0 transition-all cursor-pointer ${
                    statusFilter === f.id
                      ? 'bg-amber-400 text-indigo-950 border-amber-500'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Subjects List */}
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
              Try changing the Level/Book or status filter above.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {visibleSections.map((sec) => {
              const secStat = activeProgress.perSection.find((p) => p.id === sec.id);
              return (
                <div key={sec.id} className="care-card rounded-3xl p-3.5 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-purple-100">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-1 rounded-xl text-xs font-black text-white ${
                          isElohim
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
                        {secStat.completed}/{secStat.total} · {secStat.pct}%
                      </span>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    {sec.items.map((item) => {
                      const slots = activeData?.[item.key];
                      const checkedCount = ALL_SLOT_KEYS.reduce(
                        (acc, k) => acc + (slots?.[k]?.checked ? 1 : 0),
                        0
                      );
                      const isDone = checkedCount === ALL_SLOT_KEYS.length;

                      return (
                        <div
                          key={item.key}
                          className={`rounded-2xl p-3 border transition-colors space-y-2.5 ${
                            isDone
                              ? 'bg-emerald-50/55 border-emerald-300'
                              : checkedCount > 0
                              ? 'bg-amber-50/30 border-amber-200'
                              : 'bg-slate-50/60 border-slate-200/80'
                          }`}
                        >
                          {/* Subject Title + Count */}
                          <div className="flex items-start justify-between gap-2">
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
                              {checkedCount}/{ALL_SLOT_KEYS.length}
                            </span>
                          </div>

                          {/* Editable M1 - M3 Buttons (Large & Comfortable for Phone!) */}
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {MEMBER_SLOTS.map((slot) => {
                              const data = slots?.[slot.key];
                              const checked = Boolean(data?.checked && data?.name);
                              return (
                                <button
                                  key={slot.key}
                                  type="button"
                                  disabled={!member}
                                  onClick={() =>
                                    openSlotPicker({
                                      academy: activeAcademy,
                                      itemKey: item.key,
                                      itemLabel: item.label,
                                      slotKey: slot.key,
                                      slotLabel: slot.label,
                                      currentData: data,
                                    })
                                  }
                                  className={`w-full text-left rounded-xl px-3 py-2.5 border transition-all active:scale-[0.98] cursor-pointer disabled:opacity-60 flex items-center justify-between gap-2 ${
                                    checked ? slot.checkedCls : slot.emptyCls
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-black shrink-0 ${slot.badgeCls}`}
                                    >
                                      {slot.short}
                                    </span>
                                    <div className="min-w-0">
                                      <p className="text-xs font-extrabold truncate">
                                        {checked ? data?.name : `Select ${slot.label}`}
                                      </p>
                                      {checked && data?.checkedAt ? (
                                        <p className="text-[9.5px] opacity-75 truncate">
                                          {formatStamp(data.checkedAt)}
                                        </p>
                                      ) : (
                                        <p className="text-[9.5px] opacity-70">
                                          Tap to search &amp; save
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                  {checked ? (
                                    <span className="w-6 h-6 rounded-lg bg-white/80 flex items-center justify-center shrink-0">
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </span>
                                  ) : (
                                    <span className="w-6 h-6 rounded-lg bg-white/90 flex items-center justify-center shrink-0">
                                      <Plus className="w-3.5 h-3.5" />
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          {/* Read-Only Signer Slots (TCH / LDR / S/J / OV) — tap to see appointed signers list */}
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-0.5">
                            {SIGNER_SLOTS.map((slot) => {
                              const data = slots?.[slot.key];
                              const checked = Boolean(data?.checked);
                              const roleKey: AcademyRoleKey =
                                slot.key === 'teacher'
                                  ? 'teacherMemberIds'
                                  : slot.key === 'leader'
                                  ? 'leaderMemberIds'
                                  : slot.key === 'sj'
                                  ? 'sjMemberIds'
                                  : 'ovMemberIds';
                              return (
                                <button
                                  key={slot.key}
                                  type="button"
                                  onClick={() => setRolesSheetRole(roleKey)}
                                  title={`View ${slot.label} list`}
                                  className={`text-left rounded-xl px-2.5 py-1.5 border text-[10px] transition-all active:scale-[0.98] cursor-pointer ${
                                    checked
                                      ? slot.checkedCls
                                      : 'bg-white/70 border-slate-200 text-slate-400 hover:border-amber-300'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-black uppercase tracking-tight">
                                      {slot.short}
                                    </span>
                                    {checked ? (
                                      <Check className="w-3 h-3 shrink-0" />
                                    ) : (
                                      <Lock className="w-2.5 h-2.5 opacity-55 shrink-0" />
                                    )}
                                  </div>
                                  <p
                                    className="font-bold truncate mt-0.5 text-[10px]"
                                    title={data?.name || ''}
                                  >
                                    {checked ? data?.name || 'Confirmed' : 'Pending'}
                                  </p>
                                  {checked && data?.checkedAt && (
                                    <p className="text-[8.5px] opacity-75 truncate">
                                      {formatStamp(data.checkedAt)}
                                    </p>
                                  )}
                                </button>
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
          </>
        )}
      </main>

      {/* Mobile Bottom Tab Bar — Thumb-Friendly Elohim, Preaching & Listener Tabs! */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-[10130] care-bottom-nav px-1.5 py-1.5 h-[66px] flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => handleSwitchTab('elohim')}
          className={`flex-1 h-full rounded-2xl px-1.5 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
            isElohim
              ? 'bg-gradient-to-br from-indigo-950 via-purple-900 to-pink-800 border border-amber-400/80 text-amber-50 shadow-md'
              : 'bg-white/85 border border-slate-200 text-indigo-950'
          }`}
        >
          <GraduationCap className="w-4 h-4 shrink-0" />
          <span className="text-[10px] font-black leading-tight truncate max-w-full">
            Elohim
          </span>
          <span
            className={`text-[9px] font-extrabold tabular-nums leading-none ${
              isElohim ? 'text-amber-300' : 'text-purple-700'
            }`}
          >
            {elohimProgress.pct}%
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSwitchTab('preachingAcademy')}
          className={`flex-1 h-full rounded-2xl px-1.5 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
            isPreaching
              ? 'bg-gradient-to-br from-teal-900 via-emerald-800 to-sky-900 border border-amber-400/80 text-amber-50 shadow-md'
              : 'bg-white/85 border border-slate-200 text-indigo-950'
          }`}
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span className="text-[10px] font-black leading-tight truncate max-w-full">
            Preaching
          </span>
          <span
            className={`text-[9px] font-extrabold tabular-nums leading-none ${
              isPreaching ? 'text-amber-300' : 'text-teal-700'
            }`}
          >
            {preachingProgress.pct}%
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSwitchTab('listener')}
          className={`flex-1 h-full rounded-2xl px-1.5 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
            isListener
              ? 'bg-gradient-to-br from-amber-700 via-rose-800 to-purple-950 border border-amber-400/80 text-amber-50 shadow-md'
              : 'bg-white/85 border border-slate-200 text-indigo-950'
          }`}
        >
          <Headphones className="w-4 h-4 shrink-0" />
          <span className="text-[10px] font-black leading-tight truncate max-w-full">
            Listener
          </span>
          <span
            className={`text-[9px] font-extrabold tabular-nums leading-none ${
              isListener ? 'text-amber-300' : 'text-amber-800'
            }`}
          >
            {totalCombinedListens}
          </span>
        </button>
      </nav>

      {/* Phone-Friendly Bottom Sheet / Modal for Member 1 - 3 Search, Select & Save */}
      {editingSlot &&
        createPortal(
          <div
            className="fixed inset-0 z-[10300] bg-slate-950/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={closeSlotPicker}
          >
            <div
              className="w-full sm:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border-t-2 sm:border-2 border-amber-400 shadow-2xl flex flex-col max-h-[88vh] overflow-hidden animate-pop"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Sheet Header */}
              <div className="px-4 py-3.5 bg-gradient-to-r from-indigo-950 via-purple-900 to-indigo-950 text-white flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="inline-block px-2 py-0.5 rounded-full bg-amber-400 text-indigo-950 text-[10px] font-black uppercase">
                    {editingSlot.slotLabel}
                  </span>
                  <p className="text-xs font-extrabold text-amber-50 mt-1 line-clamp-2">
                    {editingSlot.itemLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeSlotPicker}
                  className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Search Input */}
              <div className="p-3.5 border-b border-purple-100 space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-purple-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    ref={pickerInputRef}
                    type="text"
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                    placeholder="Search member name..."
                    className="w-full pl-10 pr-9 py-3 rounded-2xl bg-purple-50/60 border-2 border-purple-200 focus:border-purple-500 focus:bg-white outline-none text-sm font-bold text-indigo-950"
                  />
                  {pickerQuery && (
                    <button
                      type="button"
                      onClick={() => setPickerQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {pickedMember && (
                  <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-400 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span className="text-xs font-black text-emerald-950 truncate">
                        Selected: {pickedMember.name}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickedMember(null)}
                      className="text-[11px] font-extrabold text-rose-600 hover:underline shrink-0 cursor-pointer"
                    >
                      Change
                    </button>
                  </div>
                )}

                {saveError && (
                  <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-300 text-rose-700 text-xs font-bold">
                    {saveError}
                  </div>
                )}
              </div>

              {/* Scrollable Member Names List (Names Only!) */}
              <div className="flex-1 overflow-y-auto care-scroll divide-y divide-purple-50 min-h-[180px]">
                {filteredCandidates.length === 0 ? (
                  <div className="p-6 text-center text-xs font-bold text-slate-500">
                    No matching member found.
                  </div>
                ) : (
                  filteredCandidates.map((m) => {
                    const isSelected = pickedMember?.id === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPickedMember(m)}
                        className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-50 text-emerald-950'
                            : 'hover:bg-amber-50/70 text-indigo-950'
                        }`}
                      >
                        <span className="text-sm font-extrabold truncate">{m.name}</span>
                        {isSelected ? (
                          <span className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        ) : (
                          <span className="w-5 h-5 rounded-full border-2 border-slate-300 shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              {/* Action Footer */}
              <div className="p-3.5 border-t border-purple-100 bg-slate-50/80 flex items-center gap-2">
                {editingSlot.currentData?.checked && (
                  <button
                    type="button"
                    disabled={savingSlot}
                    onClick={handleClearSlot}
                    className="px-3 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    title="Clear this slot"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingSlot}
                  onClick={closeSlotPicker}
                  className="flex-1 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!pickedMember || savingSlot}
                  onClick={handleSaveSlot}
                  className="flex-[1.5] care-btn-primary py-2.5 rounded-xl text-xs font-extrabold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4 text-amber-300" />
                  {savingSlot ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Phone-Friendly Bottom Sheet / Modal for Teacher, Leader, S/J & Overseer List */}
      {rolesSheetRole &&
        createPortal(
          <div
            className="fixed inset-0 z-[10300] bg-slate-950/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setRolesSheetRole(null)}
          >
            <div
              className="w-full sm:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border-t-2 sm:border-2 border-amber-400 shadow-2xl flex flex-col max-h-[85vh] overflow-hidden animate-pop"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="px-4 py-3.5 bg-gradient-to-r from-indigo-950 via-purple-900 to-teal-900 text-white flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Shield className="w-4 h-4 text-amber-300 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-black truncate">Academy Signers List</h3>
                    <p className="text-[10px] font-bold text-amber-200/90">
                      Teacher · Leader · Saengdonim / Jibsanim · Overseer
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRolesSheetRole(null)}
                  className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 4 Role Tabs */}
              <div className="p-2.5 border-b border-purple-100 grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-50/70">
                {ACADEMY_ROLE_DEFS.map((def) => {
                  const Icon = def.icon;
                  const active = rolesSheetRole === def.key;
                  const count = rosterByRole[def.key].length;
                  return (
                    <button
                      key={def.key}
                      type="button"
                      onClick={() => setRolesSheetRole(def.key)}
                      className={`px-2.5 py-2 rounded-xl text-[11px] font-extrabold border flex items-center justify-between gap-1 cursor-pointer transition-all ${
                        active
                          ? `bg-gradient-to-r ${def.headerCls} text-white border-transparent shadow-sm`
                          : 'bg-white border-slate-200 text-slate-700 hover:border-amber-300'
                      }`}
                    >
                      <span className="flex items-center gap-1 min-w-0">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{def.short}</span>
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] tabular-nums shrink-0 ${
                          active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Members in Selected Role */}
              {(() => {
                const activeDef = ACADEMY_ROLE_DEFS.find((d) => d.key === rolesSheetRole)!;
                const list = rosterByRole[rolesSheetRole];
                return (
                  <div className="flex-1 overflow-y-auto care-scroll p-3.5 space-y-2 min-h-[200px]">
                    <p className="text-xs font-black text-indigo-950">
                      {activeDef.label} ({list.length})
                    </p>
                    {list.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs font-bold text-slate-500">
                        No {activeDef.label} appointed yet.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {list.map((m, idx) => (
                          <div
                            key={m.id}
                            className={`rounded-2xl px-3 py-2.5 border flex items-center gap-3 ${activeDef.badgeCls}`}
                          >
                            <span className="w-6 h-6 rounded-full bg-white/80 text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums">
                              {idx + 1}
                            </span>
                            <MemberAvatar name={m.name} photo={m.photo} size="sm" />
                            <span className="text-sm font-extrabold truncate">{m.name}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Footer */}
              <div className="p-3 border-t border-purple-100 bg-slate-50/80">
                <button
                  type="button"
                  onClick={() => setRolesSheetRole(null)}
                  className="w-full py-2.5 rounded-xl bg-indigo-950 text-amber-100 text-xs font-extrabold cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
