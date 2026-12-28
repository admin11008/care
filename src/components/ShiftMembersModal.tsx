import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { HierarchyState, UnitNode } from '../types/care';
import { formatNodeWithIdentity } from '../utils/ordering';
import { CuteSelect } from './CuteSelect';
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

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-3 sm:p-4 bg-slate-900/55"
      onClick={onCancel}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md max-h-[88dvh] overflow-y-auto care-scroll rounded-3xl bg-white border-2 border-amber-400 shadow-2xl p-5 space-y-4 animate-pop"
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
            <CuteSelect
              value={projectId}
              tone="pink"
              menuTitle="Main Zion"
              className="mt-1 w-full py-2"
              onChange={handleProjectChange}
              options={activeProjects.map((p) => ({ value: p.id, label: p.name }))}
            />
          </div>

          <div>
            <label className="text-[10px] font-extrabold text-violet-600 uppercase">2. Zion</label>
            <CuteSelect
              value={areaId}
              tone="violet"
              menuTitle="Zion"
              className="mt-1 w-full py-2"
              disabled={areas.length === 0}
              placeholder="No Zions"
              onChange={handleAreaChange}
              options={areas.map((a) => ({ value: a.id, label: a.name }))}
            />
          </div>

          <div>
            <label className="text-[10px] font-extrabold text-sky-600 uppercase">
              3. Age / Category
            </label>
            <CuteSelect
              value={ageId}
              tone="sky"
              menuTitle="Age Category"
              className="mt-1 w-full py-2"
              disabled={ages.length === 0}
              placeholder="No Ages"
              onChange={handleAgeChange}
              options={ages.map((ag) => ({ value: ag.id, label: ag.name }))}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[10px] font-extrabold text-amber-600 uppercase">
                4. Group
              </label>
              <CuteSelect
                value={groupId}
                tone="amber"
                menuTitle="Group"
                className="mt-1 w-full py-2"
                disabled={groups.length === 0}
                placeholder="No Groups"
                onChange={handleGroupChange}
                options={groups.map((g) => ({
                  value: g.id,
                  label: formatNodeWithIdentity(g, 'group'),
                }))}
              />
            </div>

            <div>
              <label className="text-[10px] font-extrabold text-emerald-600 uppercase">
                5. Unit
              </label>
              <CuteSelect
                value={unitId}
                tone="emerald"
                menuTitle="Unit"
                className="mt-1 w-full py-2"
                disabled={units.length === 0}
                placeholder="No Units"
                onChange={setUnitId}
                options={units.map((u) => ({
                  value: u.id,
                  label: formatNodeWithIdentity(u, 'unit'),
                }))}
              />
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
    </div>,
    document.body
  );
};
