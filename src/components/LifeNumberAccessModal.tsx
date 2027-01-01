import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CareUser, HierarchyState, Member } from '../types/care';
import { updateUserAccess } from '../services/careService';
import { getMemberHierarchyFields } from '../utils/scope';
import { maskLifeNumber } from '../utils/lifeNumber';
import { stripPrefixNum } from '../utils/ordering';
import {
  AlertCircle,
  Check,
  Eye,
  EyeOff,
  IdCard,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';

interface LifeNumberAccessModalProps {
  open: boolean;
  targetUser: CareUser;
  fullHierarchy: HierarchyState;
  onClose: () => void;
}

function isMemberInUserAssignments(member: Member, user: CareUser): boolean {
  if (!user.assignments || user.assignments.length === 0) return false;
  return user.assignments.some((a) => {
    if (a.level === 'project') return member.projectId === a.nodeId;
    if (a.level === 'area') return member.areaId === a.nodeId;
    if (a.level === 'age') return member.ageId === a.nodeId;
    if (a.level === 'group') return member.groupId === a.nodeId;
    return member.unitId === a.nodeId;
  });
}

export const LifeNumberAccessModal: React.FC<LifeNumberAccessModalProps> = ({
  open,
  targetUser,
  fullHierarchy,
  onClose,
}) => {
  // ONLY members inside this leader's appointed Group / Unit / Scope!
  const scopedMembers = useMemo(() => {
    return fullHierarchy.members
      .filter((m) => !m.deleted && isMemberInUserAssignments(m, targetUser))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [fullHierarchy.members, targetUser]);

  const scopedIdSet = useMemo(() => new Set(scopedMembers.map((m) => m.id)), [scopedMembers]);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>();
    (targetUser.lifeNumberViewMemberIds || []).forEach((id) => {
      if (scopedIdSet.has(id)) initial.add(id);
    });
    return initial;
  });

  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'granted' | 'masked'>('all');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedMembers.filter((m) => {
      const granted = selectedIds.has(m.id);
      if (filterMode === 'granted' && !granted) return false;
      if (filterMode === 'masked' && granted) return false;
      if (!q) return true;
      const f = getMemberHierarchyFields(m, fullHierarchy);
      return (
        m.name.toLowerCase().includes(q) ||
        (m.lifeNumber || '').toLowerCase().includes(q) ||
        f.area.toLowerCase().includes(q) ||
        f.group.toLowerCase().includes(q) ||
        f.unit.toLowerCase().includes(q)
      );
    });
  }, [scopedMembers, selectedIds, filterMode, query, fullHierarchy]);

  if (!open) return null;

  const toggleMember = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAllFiltered = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      filtered.forEach((m) => next.add(m.id));
      return next;
    });
  };

  const handleClearAll = () => {
    setSelectedIds(new Set());
  };

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      // Strictly persist ONLY member IDs belonging to this leader's appointed scope
      const safeIds = Array.from(selectedIds).filter((id) => scopedIdSet.has(id));
      await updateUserAccess(targetUser.uid, {
        lifeNumberViewMemberIds: safeIds,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not save Life Number view permissions.'
      );
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10180] bg-indigo-950/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[88vh] rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden flex flex-col animate-pop">
        {/* Royal Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-teal-900 border-b-2 border-amber-400 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-300 flex items-center justify-center shrink-0">
              <IdCard className="w-5 h-5 text-amber-200" />
            </div>
            <div className="min-w-0">
              <h3 style={{ color: '#FFFFFF' }} className="text-sm sm:text-base font-black truncate">
                Life Number View Access · {targetUser.displayName}
              </h3>
              <p className="text-[10px] font-bold text-amber-100/90 truncate">
                Only members from appointed Group / Unit / Scope ({scopedMembers.length} members)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Info Banner */}
        <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex items-center gap-2 text-[11px] font-bold text-amber-950 shrink-0">
          <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            Unchecked members ALWAYS show as <strong>******</strong> (e.g.{' '}
            <code>V02-******-11395</code>). Only checked members below will be visible in full to{' '}
            <strong>{targetUser.displayName}</strong>.
          </span>
        </div>

        {error && (
          <div className="mx-4 mt-2.5 px-3 py-2 rounded-xl bg-rose-50 border border-rose-300 text-xs font-bold text-rose-700 flex items-center gap-1.5 shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {scopedMembers.length === 0 ? (
          <div className="p-10 text-center space-y-2 flex-1 flex flex-col items-center justify-center">
            <EyeOff className="w-10 h-10 text-slate-300" />
            <p className="text-sm font-black text-indigo-950">No Appointed Scope Members Found</p>
            <p className="text-xs font-semibold text-slate-500 max-w-sm">
              Assign a <strong>Group, Unit, Age, or Zion</strong> to{' '}
              <strong>{targetUser.displayName}</strong> first. Admin can only grant Life Number view
              access for members inside that leader&apos;s appointed scope.
            </p>
          </div>
        ) : (
          <>
            {/* Search & Bulk Controls */}
            <div className="px-4 py-2.5 bg-purple-50/70 border-b border-purple-100 space-y-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search member name, life no, group, unit..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
                  />
                </div>
                <div className="inline-flex p-0.5 rounded-xl bg-white border border-purple-200">
                  {(
                    [
                      ['all', `All (${scopedMembers.length})`],
                      ['granted', `Visible (${selectedIds.size})`],
                      ['masked', `Masked (${Math.max(0, scopedMembers.length - selectedIds.size)})`],
                    ] as const
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFilterMode(id)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer ${
                        filterMode === id ? 'bg-indigo-950 text-amber-200' : 'text-slate-600'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-extrabold">
                <span className="text-indigo-950 tabular-nums">
                  Granted: <strong className="text-emerald-700">{selectedIds.size}</strong> /{' '}
                  {scopedMembers.length} members
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSelectAllFiltered}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-400 text-emerald-900 text-[10px] font-black cursor-pointer"
                  >
                    Select Shown ({filtered.length})
                  </button>
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-800 text-[10px] font-black cursor-pointer"
                  >
                    Mask All
                  </button>
                </div>
              </div>
            </div>

            {/* Members List */}
            <div className="flex-1 overflow-y-auto care-scroll divide-y divide-purple-50">
              {filtered.length === 0 ? (
                <p className="py-10 text-center text-xs font-bold text-slate-400">
                  No members match your filter.
                </p>
              ) : (
                filtered.map((m) => {
                  const granted = selectedIds.has(m.id);
                  const f = getMemberHierarchyFields(m, fullHierarchy);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleMember(m.id)}
                      className={`w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                        granted ? 'bg-emerald-50/60 hover:bg-emerald-50' : 'bg-white hover:bg-amber-50/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            granted
                              ? 'bg-emerald-600 border-emerald-700 text-white'
                              : 'bg-white border-slate-300 text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-black text-indigo-950 truncate">{m.name}</p>
                          <p className="text-[10px] font-bold text-slate-500 truncate">
                            {f.area} · {f.age} · G{stripPrefixNum(f.group)} · U{stripPrefixNum(f.unit)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {m.lifeNumber ? (
                          <span
                            className={`px-2 py-0.5 rounded-lg border text-[10px] font-black tabular-nums inline-flex items-center gap-1 ${
                              granted
                                ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                                : 'bg-slate-100 border-slate-300 text-slate-600'
                            }`}
                          >
                            {granted ? (
                              <>
                                <Eye className="w-3 h-3" />
                                {m.lifeNumber}
                              </>
                            ) : (
                              <>
                                <EyeOff className="w-3 h-3" />
                                {maskLifeNumber(m.lifeNumber)}
                              </>
                            )}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-slate-400">No Life No</span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* Footer */}
        <div className="px-4 py-3 bg-purple-50/70 border-t border-purple-200 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-purple-200 bg-white text-xs font-extrabold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || scopedMembers.length === 0}
            onClick={() => void handleSave()}
            className="care-btn-primary px-5 py-2 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
          >
            {saving ? 'Saving...' : `Save Access (${selectedIds.size})`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
