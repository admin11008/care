import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  AcademyRoleRoster,
  AcademySlotKey,
  CareUser,
  HierarchyState,
  Member,
  MemberAcademyRecord,
} from '../types/care';
import { resolveActorName, saveAcademySlot } from '../services/careService';
import {
  ELOHIM_SECTIONS,
  PREACHING_ACADEMY_SECTIONS,
  type AcademySectionDef,
} from '../utils/academies';
import { useStudyCatalog } from '../utils/studySubjects';
import { MemberSearchPicker } from './MemberSearchPicker';
import { resolveRosterMembers } from './AcademyRolesModal';
import {
  Award,
  Check,
  CheckCircle2,
  Crown,
  GraduationCap,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';

type ConfirmRoleSlot = 'teacher' | 'leader' | 'sj' | 'ov';

const ROLE_OPTIONS: {
  slotKey: ConfirmRoleSlot;
  rosterKey: 'teacherMemberIds' | 'leaderMemberIds' | 'sjMemberIds' | 'ovMemberIds';
  label: string;
  short: string;
  activeCls: string;
  chipCls: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    slotKey: 'teacher',
    rosterKey: 'teacherMemberIds',
    label: 'Teacher',
    short: 'Teacher',
    activeCls: 'bg-cyan-700 border-amber-300 text-white',
    chipCls: 'bg-cyan-50 border-cyan-400 text-cyan-950 hover:bg-cyan-100',
    icon: GraduationCap,
  },
  {
    slotKey: 'leader',
    rosterKey: 'leaderMemberIds',
    label: 'Leader',
    short: 'Leader',
    activeCls: 'bg-indigo-700 border-amber-300 text-white',
    chipCls: 'bg-indigo-50 border-indigo-400 text-indigo-950 hover:bg-indigo-100',
    icon: Users,
  },
  {
    slotKey: 'sj',
    rosterKey: 'sjMemberIds',
    label: 'Saengdonim / Jibsanim',
    short: 'S/J',
    activeCls: 'bg-amber-600 border-amber-200 text-white',
    chipCls: 'bg-amber-50 border-amber-400 text-amber-950 hover:bg-amber-100',
    icon: Award,
  },
  {
    slotKey: 'ov',
    rosterKey: 'ovMemberIds',
    label: 'Overseer',
    short: 'Overseer',
    activeCls: 'bg-emerald-700 border-amber-300 text-white',
    chipCls: 'bg-emerald-50 border-emerald-400 text-emerald-950 hover:bg-emerald-100',
    icon: Crown,
  },
];

interface AcademyQuickConfirmModalProps {
  open: boolean;
  onClose: () => void;
  defaultMode: 'elohim' | 'preachingAcademy';
  defaultMember?: Member | null;
  roster: AcademyRoleRoster;
  fullHierarchy: HierarchyState;
  academiesByMember: Record<string, MemberAcademyRecord>;
  careUser: CareUser;
}

export const AcademyQuickConfirmModal: React.FC<AcademyQuickConfirmModalProps> = ({
  open,
  onClose,
  defaultMode,
  defaultMember = null,
  roster,
  fullHierarchy,
  academiesByMember,
  careUser,
}) => {
  const isAdmin = careUser.role === 'admin';
  const catalog = useStudyCatalog(open);
  const allActiveMembers = useMemo(
    () => fullHierarchy.members.filter((m) => !m.deleted),
    [fullHierarchy.members]
  );

  // Pick initial role based on user's appointed roles
  const initialRole: ConfirmRoleSlot = useMemo(() => {
    const myId = careUser.linkedMemberId || '';
    if (careUser.canSignTeacher || (myId && roster.teacherMemberIds.includes(myId))) return 'teacher';
    if (careUser.canSignLeader || (myId && roster.leaderMemberIds.includes(myId))) return 'leader';
    if (careUser.canSignSJ || (myId && roster.sjMemberIds.includes(myId))) return 'sj';
    if (careUser.canSignOV || (myId && roster.ovMemberIds.includes(myId))) return 'ov';
    return 'teacher';
  }, [careUser, roster]);

  const [roleSlot, setRoleSlot] = useState<ConfirmRoleSlot>(initialRole);
  const [academyMode, setAcademyMode] = useState<'elohim' | 'preachingAcademy'>(defaultMode);
  const [targetMember, setTargetMember] = useState<Member | null>(defaultMember);
  const [signerMember, setSignerMember] = useState<Member | null>(() => {
    if (careUser.linkedMemberId) {
      return allActiveMembers.find((m) => m.id === careUser.linkedMemberId) || null;
    }
    return null;
  });
  const [signerQuery, setSignerQuery] = useState('');
  const [sectionId, setSectionId] = useState<string>('');
  const [subjectSearch, setSubjectSearch] = useState('');
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const roleDef = ROLE_OPTIONS.find((r) => r.slotKey === roleSlot) || ROLE_OPTIONS[0];
  const appointedForRole = useMemo(
    () => resolveRosterMembers(roster[roleDef.rosterKey] || [], fullHierarchy.members),
    [roster, roleDef.rosterKey, fullHierarchy.members]
  );

  // Merge built-in + custom catalog subjects so every Level / Book / Subject appears live
  const sections: AcademySectionDef[] = useMemo(() => {
    const base =
      academyMode === 'elohim' ? ELOHIM_SECTIONS : PREACHING_ACADEMY_SECTIONS;
    const customSubs = catalog.subjects.filter(
      (s) => s.academy === academyMode && s.isCustom
    );
    if (customSubs.length === 0) return base;
    const cloned = base.map((sec) => ({ ...sec, items: [...sec.items] }));
    const existingKeys = new Set<string>();
    cloned.forEach((sec) => sec.items.forEach((it) => existingKeys.add(it.key)));
    customSubs.forEach((sub) => {
      if (existingKeys.has(sub.subjectKey)) return;
      const match = cloned.find(
        (s) =>
          s.label.toLowerCase() === sub.sectionLabel.toLowerCase() ||
          s.shortLabel.toLowerCase() === sub.sectionLabel.toLowerCase() ||
          s.id.toLowerCase() === sub.sectionLabel.toLowerCase()
      );
      if (match) {
        match.items.push({ key: sub.subjectKey, label: sub.subjectLabel });
      } else {
        cloned.push({
          id: sub.sectionLabel,
          label: sub.sectionLabel,
          shortLabel: sub.sectionLabel.slice(0, 8),
          items: [{ key: sub.subjectKey, label: sub.subjectLabel }],
        });
      }
      existingKeys.add(sub.subjectKey);
    });
    return cloned;
  }, [academyMode, catalog.subjects]);

  const activeSection = useMemo(
    () => sections.find((s) => s.id === sectionId) || sections[0],
    [sections, sectionId]
  );

  const visibleSubjects = useMemo(() => {
    if (!activeSection) return [];
    const q = subjectSearch.trim().toLowerCase();
    if (!q) return activeSection.items;
    return activeSection.items.filter((it) => it.label.toLowerCase().includes(q));
  }, [activeSection, subjectSearch]);

  if (!open) return null;

  const targetRec = targetMember ? academiesByMember[targetMember.id] : undefined;
  const targetStore = targetRec
    ? academyMode === 'elohim'
      ? targetRec.elohim || {}
      : targetRec.preachingAcademy || {}
    : {};

  // Determine confirmedBy display name (Members-list name preferred!)
  const resolvedSignerName =
    signerMember?.name ||
    resolveActorName(careUser, fullHierarchy.members);

  const signerIsAppointed = Boolean(
    isAdmin ||
      (roleSlot === 'teacher' && careUser.canSignTeacher) ||
      (roleSlot === 'leader' && careUser.canSignLeader) ||
      (roleSlot === 'sj' && careUser.canSignSJ) ||
      (roleSlot === 'ov' && careUser.canSignOV) ||
      (signerMember && (roster[roleDef.rosterKey] || []).includes(signerMember.id))
  );

  const toggleSubject = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setStatusMsg(null);
  };

  const handleConfirm = async () => {
    setStatusMsg(null);
    if (!targetMember) {
      setStatusMsg({ type: 'err', text: 'Please search and select a Member first.' });
      return;
    }
    if (!signerMember && !isAdmin) {
      setStatusMsg({
        type: 'err',
        text: `Please select an appointed ${roleDef.label} from the Members list.`,
      });
      return;
    }
    if (!signerIsAppointed) {
      setStatusMsg({
        type: 'err',
        text: `Selected member is not appointed as ${roleDef.label}. Admin can appoint them inside Team.`,
      });
      return;
    }
    if (selectedKeys.size === 0) {
      setStatusMsg({ type: 'err', text: 'Please select at least 1 subject to confirm.' });
      return;
    }
    setSaving(true);
    try {
      const now = Date.now();
      const keys = Array.from(selectedKeys);
      for (const itemKey of keys) {
        await saveAcademySlot(
          academyMode,
          targetMember,
          itemKey,
          roleSlot as AcademySlotKey,
          { name: resolvedSignerName, checked: true, checkedAt: now },
          careUser,
          resolvedSignerName
        );
      }
      setStatusMsg({
        type: 'ok',
        text: `✓ Confirmed ${keys.length} subject${keys.length > 1 ? 's' : ''} for ${targetMember.name} as ${roleDef.label} (${resolvedSignerName})!`,
      });
      setSelectedKeys(new Set());
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save confirmation.',
      });
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10165] bg-indigo-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[92dvh] rounded-3xl bg-white border-2 border-amber-400 shadow-2xl flex flex-col overflow-hidden animate-pop">
        {/* Royal Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-emerald-900 border-b-2 border-amber-400 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h3 style={{ color: '#FFFFFF' }} className="text-sm font-black truncate">
                Quick Confirm · Any Member &amp; Any Academy
              </h3>
              <p className="text-[10px] font-bold text-amber-100/90">
                Search Member, Academy, Level/Book &amp; Subject — works even without Leader scope!
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 overflow-y-auto care-scroll space-y-3 flex-1">
          {statusMsg && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs font-extrabold flex items-center gap-1.5 ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                  : 'bg-rose-50 border-rose-400 text-rose-800'
              }`}
            >
              {statusMsg.type === 'ok' && <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
              <span>{statusMsg.text}</span>
            </div>
          )}

          {/* Step 1: Role */}
          <div className="space-y-1.5">
            <label className="text-[10px] font-black uppercase tracking-wider text-indigo-900 block">
              1. Confirmation Role
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ROLE_OPTIONS.map((r) => {
                const Icon = r.icon;
                const active = r.slotKey === roleSlot;
                return (
                  <button
                    key={r.slotKey}
                    type="button"
                    onClick={() => {
                      setRoleSlot(r.slotKey);
                      setStatusMsg(null);
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                      active ? r.activeCls : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {r.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Who is Confirming (Appointed Members List Name!) */}
          <div className="space-y-1.5 rounded-2xl bg-amber-50/60 border border-amber-300 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[10px] font-black uppercase tracking-wider text-amber-950">
                2. Confirming {roleDef.short} Name (Members List)
              </label>
              <span
                className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                  signerIsAppointed
                    ? 'bg-emerald-100 border border-emerald-400 text-emerald-900'
                    : 'bg-rose-100 border border-rose-300 text-rose-800'
                }`}
              >
                {signerIsAppointed ? '✓ Appointed' : 'Not Appointed'}
              </span>
            </div>

            {appointedForRole.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {appointedForRole.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSignerMember(m);
                      setSignerQuery('');
                      setStatusMsg(null);
                    }}
                    className={`px-2 py-0.5 rounded-lg border text-[10px] font-extrabold cursor-pointer ${
                      signerMember?.id === m.id
                        ? 'bg-indigo-950 border-amber-400 text-amber-200'
                        : roleDef.chipCls
                    }`}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            )}

            <MemberSearchPicker
              value={signerMember ? signerMember.name : signerQuery}
              onSelect={(m) => {
                setSignerMember(m);
                setSignerQuery('');
                setStatusMsg(null);
              }}
              members={allActiveMembers}
              hierarchy={fullHierarchy}
              compact={false}
              tone="amber"
              placeholder={`Search ${roleDef.label} from Members list...`}
            />
          </div>

          {/* Step 3: Target Member (All Members — no scope restriction!) */}
          <div className="space-y-1">
            <label className="text-[10px] font-black uppercase tracking-wider text-indigo-900 block">
              3. Select Member ({allActiveMembers.length} total in Zion)
            </label>
            <MemberSearchPicker
              value={targetMember ? targetMember.name : ''}
              onSelect={(m) => {
                setTargetMember(m);
                setSelectedKeys(new Set());
                setStatusMsg(null);
              }}
              members={allActiveMembers}
              hierarchy={fullHierarchy}
              compact={false}
              tone="violet"
              placeholder="Search any Member name or Life No..."
            />
          </div>

          {/* Step 4: Academy + Level / Book */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-indigo-900 block">
                4. Academy
              </label>
              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-purple-50 border border-purple-200">
                <button
                  type="button"
                  onClick={() => {
                    setAcademyMode('elohim');
                    setSectionId('');
                    setSelectedKeys(new Set());
                  }}
                  className={`py-1.5 rounded-lg text-[11px] font-black cursor-pointer ${
                    academyMode === 'elohim'
                      ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-200 shadow-xs'
                      : 'text-slate-700'
                  }`}
                >
                  Elohim Academy
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAcademyMode('preachingAcademy');
                    setSectionId('');
                    setSelectedKeys(new Set());
                  }}
                  className={`py-1.5 rounded-lg text-[11px] font-black cursor-pointer ${
                    academyMode === 'preachingAcademy'
                      ? 'bg-gradient-to-r from-emerald-950 to-teal-800 text-amber-200 shadow-xs'
                      : 'text-slate-700'
                  }`}
                >
                  Preaching Acad.
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-wider text-indigo-900 block">
                5. Level / Book
              </label>
              <select
                value={activeSection?.id || ''}
                onChange={(e) => {
                  setSectionId(e.target.value);
                  setSelectedKeys(new Set());
                }}
                className="w-full px-3 py-2 rounded-xl bg-white border border-purple-300 text-xs font-extrabold text-indigo-950 outline-none focus:border-amber-500"
              >
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.items.length} subjects)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Step 5: Subject Multi-Select Checklist */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-[10px] font-black uppercase tracking-wider text-indigo-900">
                6. Select Subject(s) · {activeSection?.label}
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedKeys(new Set(visibleSubjects.map((s) => s.key)))
                  }
                  className="text-[10px] font-black text-violet-700 hover:underline cursor-pointer"
                >
                  Select All
                </button>
                {selectedKeys.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedKeys(new Set())}
                    className="text-[10px] font-black text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear ({selectedKeys.size})
                  </button>
                )}
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={subjectSearch}
                onChange={(e) => setSubjectSearch(e.target.value)}
                placeholder="Filter subjects..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
              />
            </div>

            <div className="max-h-56 overflow-y-auto care-scroll rounded-2xl border border-purple-200 divide-y divide-purple-100 bg-white">
              {visibleSubjects.length === 0 ? (
                <p className="py-6 text-center text-xs font-bold text-slate-400">
                  No subjects match.
                </p>
              ) : (
                visibleSubjects.map((it) => {
                  const selected = selectedKeys.has(it.key);
                  const existingSlot = targetStore[it.key]?.[roleSlot];
                  const alreadyDone = Boolean(existingSlot?.checked);
                  return (
                    <button
                      key={it.key}
                      type="button"
                      onClick={() => toggleSubject(it.key)}
                      className={`w-full px-3 py-2 text-left flex items-center gap-2 cursor-pointer transition-colors ${
                        selected ? 'bg-amber-50' : 'hover:bg-purple-50/50'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </span>
                      <span className="text-xs font-bold text-indigo-950 flex-1 min-w-0">
                        {it.label}
                      </span>
                      {alreadyDone && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-400 text-emerald-900 text-[9px] font-black shrink-0 max-w-[140px] truncate">
                          ✓ {existingSlot?.name || 'Done'}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Sticky Action Footer */}
        <div className="px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white border-t-2 border-amber-400/60 flex items-center justify-between gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={saving || !targetMember || selectedKeys.size === 0}
            onClick={() => void handleConfirm()}
            className="care-btn-primary px-5 py-2 rounded-xl text-xs font-black text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4 text-amber-300" />
            {saving
              ? 'Confirming...'
              : `Confirm ${selectedKeys.size || ''} as ${roleDef.short}`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
