import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { AcademyRoleRoster, CareUser, HierarchyState, Member } from '../types/care';
import { EMPTY_ACADEMY_ROSTER, saveAcademyRoleRoster } from '../services/careService';
import { emitOpenMemberProfile } from '../utils/careEvents';
import { getMemberHierarchyFields } from '../utils/scope';
import { MemberAvatar } from './MemberAvatar';
import { MemberSearchPicker } from './MemberSearchPicker';
import { Award, CheckCircle2, Crown, GraduationCap, Shield, Trash2, Users, X } from 'lucide-react';

export type AcademyRoleKey =
  | 'teacherMemberIds'
  | 'leaderMemberIds'
  | 'sjMemberIds'
  | 'ovMemberIds';

export const ACADEMY_ROLE_DEFS: {
  key: AcademyRoleKey;
  label: string;
  short: string;
  badgeCls: string;
  headerCls: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  {
    key: 'teacherMemberIds',
    label: 'Teacher',
    short: 'Teacher',
    badgeCls: 'bg-cyan-50 border-cyan-400 text-cyan-950',
    headerCls: 'from-cyan-700 to-teal-700',
    icon: GraduationCap,
  },
  {
    key: 'leaderMemberIds',
    label: 'Leader',
    short: 'Leader',
    badgeCls: 'bg-indigo-50 border-indigo-400 text-indigo-950',
    headerCls: 'from-indigo-700 to-violet-700',
    icon: Users,
  },
  {
    key: 'sjMemberIds',
    label: 'Saengdonim / Jibsanim',
    short: 'S/J',
    badgeCls: 'bg-amber-50 border-amber-400 text-amber-950',
    headerCls: 'from-amber-600 to-orange-600',
    icon: Award,
  },
  {
    key: 'ovMemberIds',
    label: 'Overseer',
    short: 'OV',
    badgeCls: 'bg-emerald-50 border-emerald-400 text-emerald-950',
    headerCls: 'from-emerald-700 to-teal-800',
    icon: Crown,
  },
];

export function useAcademyRoleRoster(enabled: boolean): AcademyRoleRoster {
  const [roster, setRoster] = useState<AcademyRoleRoster>(EMPTY_ACADEMY_ROSTER);

  useEffect(() => {
    if (!enabled) return;
    const unsub = onSnapshot(
      doc(db, 'config', 'academyRoles'),
      (snap) => {
        if (!snap.exists()) {
          setRoster(EMPTY_ACADEMY_ROSTER);
          return;
        }
        const d = snap.data() as Partial<AcademyRoleRoster>;
        setRoster({
          teacherMemberIds: Array.isArray(d.teacherMemberIds) ? d.teacherMemberIds : [],
          leaderMemberIds: Array.isArray(d.leaderMemberIds) ? d.leaderMemberIds : [],
          sjMemberIds: Array.isArray(d.sjMemberIds) ? d.sjMemberIds : [],
          ovMemberIds: Array.isArray(d.ovMemberIds) ? d.ovMemberIds : [],
          updatedAt: d.updatedAt,
          updatedBy: d.updatedBy,
        });
      },
      (err) => {
        console.warn('academyRoles listener error:', err);
      }
    );
    return () => unsub();
  }, [enabled]);

  return roster;
}

export function resolveRosterMembers(
  memberIds: string[],
  allMembers: Member[]
): Member[] {
  const byId = new Map<string, Member>();
  allMembers.forEach((m) => {
    if (!m.deleted) byId.set(m.id, m);
  });
  const list: Member[] = [];
  const seen = new Set<string>();
  memberIds.forEach((id) => {
    if (seen.has(id)) return;
    const m = byId.get(id);
    if (m) {
      seen.add(id);
      list.push(m);
    }
  });
  return list;
}

interface AcademyRolesModalProps {
  open: boolean;
  onClose: () => void;
  roster: AcademyRoleRoster;
  fullHierarchy: HierarchyState;
  careUser: CareUser | null;
  title: string;
}

export const AcademyRolesModal: React.FC<AcademyRolesModalProps> = ({
  open,
  onClose,
  roster,
  fullHierarchy,
  careUser,
  title,
}) => {
  const isAdmin = careUser?.role === 'admin';
  const [activeRole, setActiveRole] = useState<AcademyRoleKey>('teacherMemberIds');
  const [pickerVal, setPickerVal] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeMembers = useMemo(
    () => fullHierarchy.members.filter((m) => !m.deleted),
    [fullHierarchy.members]
  );

  if (!open) return null;

  const handleAdd = async (roleKey: AcademyRoleKey, member: Member | null) => {
    if (!isAdmin || !careUser || !member) return;
    setError(null);
    const current = roster[roleKey] || [];
    if (current.includes(member.id)) {
      setPickerVal('');
      return;
    }
    setSaving(true);
    try {
      await saveAcademyRoleRoster(
        {
          ...roster,
          [roleKey]: [...current, member.id],
        },
        careUser
      );
      setPickerVal('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to appoint member.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (roleKey: AcademyRoleKey, memberId: string) => {
    if (!isAdmin || !careUser) return;
    setError(null);
    setSaving(true);
    try {
      await saveAcademyRoleRoster(
        {
          ...roster,
          [roleKey]: (roster[roleKey] || []).filter((id) => id !== memberId),
        },
        careUser
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove member.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10160] bg-indigo-950/75 backdrop-blur-xs flex items-center justify-center p-3"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90dvh] rounded-3xl bg-white border-2 border-amber-400 shadow-2xl flex flex-col overflow-hidden animate-pop">
        {/* Royal Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-teal-900 border-b-2 border-amber-400 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex items-center gap-2">
            <Shield className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <h3 style={{ color: '#FFFFFF' }} className="text-sm font-black truncate">
                {title} · Appointed Team (Members List Names)
              </h3>
              <p className="text-[10px] font-bold text-amber-100/90">
                Teacher · Leader · Saengdonim / Jibsanim · Overseer (Synced across both Academies)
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

        {/* Content */}
        <div className="p-4 overflow-y-auto care-scroll space-y-3 flex-1">
          {error && (
            <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-300 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          {/* Admin Quick Appoint Bar */}
          {isAdmin && (
            <div className="rounded-2xl bg-amber-50/70 border border-amber-300 p-3 space-y-2">
              <p className="text-[10px] font-black uppercase text-amber-900">
                Appoint Member (Always shows Members List Name, NOT Gmail Name)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {ACADEMY_ROLE_DEFS.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    onClick={() => setActiveRole(r.key)}
                    className={`px-2.5 py-1 rounded-lg border text-[10px] font-black cursor-pointer ${
                      activeRole === r.key
                        ? 'bg-indigo-950 border-amber-400 text-amber-200'
                        : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                    }`}
                  >
                    + {r.short} ({(roster[r.key] || []).length})
                  </button>
                ))}
              </div>
              <MemberSearchPicker
                value={pickerVal}
                disabled={saving}
                onSelect={(m) => {
                  if (m) void handleAdd(activeRole, m);
                  else setPickerVal('');
                }}
                members={activeMembers}
                hierarchy={fullHierarchy}
                compact={false}
                tone="amber"
                placeholder={`Search Member to appoint as ${ACADEMY_ROLE_DEFS.find((x) => x.key === activeRole)?.label}...`}
              />
            </div>
          )}

          {/* 4 Role Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {ACADEMY_ROLE_DEFS.map((role) => {
              const members = resolveRosterMembers(roster[role.key] || [], fullHierarchy.members);
              const Icon = role.icon;
              return (
                <div
                  key={role.key}
                  className="rounded-2xl bg-white border border-purple-200 overflow-hidden shadow-xs flex flex-col"
                >
                  <div className={`px-3 py-2 bg-gradient-to-r ${role.headerCls} text-white flex items-center justify-between gap-2`}>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Icon className="w-3.5 h-3.5 text-amber-200 shrink-0" />
                      <span className="text-xs font-black truncate">{role.label}</span>
                    </div>
                    <span className="px-1.5 py-0.5 rounded-md bg-white/20 text-[10px] font-black tabular-nums shrink-0">
                      {members.length}
                    </span>
                  </div>

                  <div className="p-2.5 space-y-1.5 flex-1">
                    {members.length === 0 ? (
                      <p className="text-[11px] font-semibold text-slate-400 text-center py-3">
                        No {role.short} appointed yet
                      </p>
                    ) : (
                      members.map((m) => {
                        const f = getMemberHierarchyFields(m, fullHierarchy);
                        return (
                          <div
                            key={m.id}
                            className={`px-2 py-1.5 rounded-xl border flex items-center justify-between gap-2 ${role.badgeCls}`}
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <MemberAvatar name={m.name} photo={m.photo} size="xs" />
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => emitOpenMemberProfile(m)}
                                  className="text-xs font-black text-indigo-950 hover:text-violet-700 hover:underline truncate block cursor-pointer text-left"
                                >
                                  {m.name}
                                </button>
                                <p className="text-[9px] font-bold text-slate-500 truncate">
                                  {f.area} · {f.age} · {f.group} · {f.unit}
                                </p>
                              </div>
                            </div>
                            {isAdmin ? (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleRemove(role.key, m.id)}
                                className="p-1 rounded-lg bg-white/80 hover:bg-rose-100 text-rose-500 cursor-pointer shrink-0"
                                title={`Remove ${m.name} from ${role.label}`}
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
