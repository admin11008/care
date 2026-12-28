import React, { useEffect, useMemo, useState } from 'react';
import type { HierarchyState, UnitNode } from '../types/care';
import { formatNodeWithIdentity } from '../utils/ordering';
import { ArrowRightLeft, X } from 'lucide-react';

interface ShiftMembersModalProps {
  open: boolean;
  memberNames: string[];
  hierarchy: HierarchyState;
  onConfirm: (targetUnit: UnitNode) => Promise<void>;
  onCancel: () => void;
}

export const ShiftMembersModal: React.FC<ShiftMembersModalProps> = ({
  open,
  memberNames,
  hierarchy,
  onConfirm,
  onCancel,
}) => {
  const activeProjects = useMemo(
    () => hierarchy.projects.filter((p) => !p.deleted),
    [hierarchy.projects]
  );
  const activeAreas = useMemo(
    () => hierarchy.areas.filter((a) => !a.deleted),
    [hierarchy.areas]
  );
  const activeAges = useMemo(
    () => hierarchy.ages.filter((ag) => !ag.deleted),
    [hierarchy.ages]
  );
  const activeGroups = useMemo(
    () => hierarchy.groups.filter((g) => !g.deleted),
    [hierarchy.groups]
  );
  const activeUnits = useMemo(
    () => hierarchy.units.filter((u) => !u.deleted),
    [hierarchy.units]
  );

  const [projectId, setProjectId] = useState('');
  const [areaId, setAreaId] = useState('');
  const [ageId, setAgeId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [unitId, setUnitId] = useState('');
  const [saving, setSaving] = useState(false);

  // Initialize cascading defaults whenever modal opens
  useEffect(() => {
    if (!open) return;
    const p = activeProjects[0]?.id || '';
    setProjectId(p);
    const a = activeAreas.find((x) => x.projectId === p)?.id || '';
    setAreaId(a);
    const ag = activeAges.find((x) => x.areaId === a)?.id || '';
    setAgeId(ag);
    const g = activeGroups.find((x) => x.ageId === ag)?.id || '';
    setGroupId(g);
    const u = activeUnits.find((x) => x.groupId === g)?.id || '';
    setUnitId(u);
  }, [open, activeProjects, activeAreas, activeAges, activeGroups, activeUnits]);

  const areas = useMemo(
    () => activeAreas.filter((a) => a.projectId === projectId),
    [activeAreas, projectId]
  );
  const ages = useMemo(
    () => activeAges.filter((ag) => ag.areaId === areaId),
    [activeAges, areaId]
  );
  const groups = useMemo(
    () => activeGroups.filter((g) => g.ageId === ageId),
    [activeGroups, ageId]
  );
  const units = useMemo(
    () => activeUnits.filter((u) => u.groupId === groupId),
    [activeUnits, groupId]
  );

  const selectedUnit = units.find((u) => u.id === unitId);

  if (!open) return null;

  const handleProjectChange = (nextProjectId: string) => {
    setProjectId(nextProjectId);
    const nextArea = activeAreas.find((x) => x.projectId === nextProjectId)?.id || '';
    setAreaId(nextArea);
    const nextAge = activeAges.find((x) => x.areaId === nextArea)?.id || '';
    setAgeId(nextAge);
    const nextGroup = activeGroups.find((x) => x.ageId === nextAge)?.id || '';
    setGroupId(nextGroup);
    const nextUnit = activeUnits.find((x) => x.groupId === nextGroup)?.id || '';
    setUnitId(nextUnit);
  };

  const handleAreaChange = (nextAreaId: string) => {
    setAreaId(nextAreaId);
    const nextAge = activeAges.find((x) => x.areaId === nextAreaId)?.id || '';
    setAgeId(nextAge);
    const nextGroup = activeGroups.find((x) => x.ageId === nextAge)?.id || '';
    setGroupId(nextGroup);
    const nextUnit = activeUnits.find((x) => x.groupId === nextGroup)?.id || '';
    setUnitId(nextUnit);
  };

  const handleAgeChange = (nextAgeId: string) => {
    setAgeId(nextAgeId);
    const nextGroup = activeGroups.find((x) => x.ageId === nextAgeId)?.id || '';
    setGroupId(nextGroup);
    const nextUnit = activeUnits.find((x) => x.groupId === nextGroup)?.id || '';
    setUnitId(nextUnit);
  };

  const handleGroupChange = (nextGroupId: string) => {
    setGroupId(nextGroupId);
    const nextUnit = activeUnits.find((x) => x.groupId === nextGroupId)?.id || '';
    setUnitId(nextUnit);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUnit) return;
    setSaving(true);
    try {
      await onConfirm(selectedUnit);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs"
      onClick={onCancel}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-3xl bg-white border-2 border-purple-100 shadow-2xl p-5 space-y-4 animate-pop"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-sky-500 to-violet-500 text-white flex items-center justify-center shrink-0">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-800">
                Shift {memberNames.length === 1 ? 'Member' : `${memberNames.length} Members`}
              </h3>
              <p className="text-[11px] font-semibold text-slate-500 truncate max-w-[260px]">
                {memberNames.length <= 3
                  ? memberNames.join(', ')
                  : `${memberNames.slice(0, 2).join(', ')} +${memberNames.length - 2} more`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-[10px] font-extrabold text-pink-600 uppercase">1. Main Zion</label>
            <select
              value={projectId}
              onChange={(e) => handleProjectChange(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-purple-50/40 border border-purple-100 text-xs font-bold text-slate-700 outline-none focus:border-pink-400"
            >
              {activeProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-extrabold text-violet-600 uppercase">2. Zion</label>
            <select
              value={areaId}
              onChange={(e) => handleAreaChange(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-purple-50/40 border border-purple-100 text-xs font-bold text-slate-700 outline-none focus:border-violet-400"
            >
              {areas.length === 0 ? (
                <option value="">No Zions</option>
              ) : (
                areas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-extrabold text-sky-600 uppercase">
              3. Age / Category
            </label>
            <select
              value={ageId}
              onChange={(e) => handleAgeChange(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-xl bg-purple-50/40 border border-purple-100 text-xs font-bold text-slate-700 outline-none focus:border-sky-400"
            >
              {ages.length === 0 ? (
                <option value="">No Ages</option>
              ) : (
                ages.map((ag) => (
                  <option key={ag.id} value={ag.id}>
                    {ag.name}
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[10px] font-extrabold text-amber-600 uppercase">
                4. Group
              </label>
              <select
                value={groupId}
                onChange={(e) => handleGroupChange(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-purple-50/40 border border-purple-100 text-xs font-bold text-slate-700 outline-none focus:border-amber-400"
              >
                {groups.length === 0 ? (
                  <option value="">No Groups</option>
                ) : (
                  groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {formatNodeWithIdentity(g, 'group')}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="text-[10px] font-extrabold text-emerald-600 uppercase">
                5. Unit
              </label>
              <select
                value={unitId}
                onChange={(e) => setUnitId(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-xl bg-purple-50/40 border border-purple-100 text-xs font-bold text-slate-700 outline-none focus:border-emerald-400"
              >
                {units.length === 0 ? (
                  <option value="">No Units</option>
                ) : (
                  units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {formatNodeWithIdentity(u, 'unit')}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        </div>

        <p className="text-[11px] font-semibold text-emerald-600 bg-emerald-50 rounded-xl px-3 py-2">
          All Attendance, Tithe &amp; Preaching records will stay safely with the shifted member(s).
        </p>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!selectedUnit || saving}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-violet-600 hover:brightness-105 text-white text-xs font-extrabold cursor-pointer shadow-sm disabled:opacity-50"
          >
            {saving ? 'Shifting...' : 'Confirm Shift'}
          </button>
        </div>
      </form>
    </div>
  );
};
