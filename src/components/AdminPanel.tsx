import React, { useEffect, useMemo, useState } from 'react';
import { useCare } from '../context/CareContext';
import {
  cleanupOrphanedHierarchy,
  createHierarchyNode,
  createMember,
  deleteHierarchyNode,
  updateUserAccess,
} from '../services/careService';
import { sanitizeHierarchy } from '../utils/scope';
import {
  LEVEL_LABELS,
  type CareUser,
  type HierarchyLevel,
  type LeaderAssignment,
} from '../types/care';
import {
  Building2,
  CheckCircle2,
  Clock,
  Crown,
  FolderTree,
  Plus,
  Shield,
  Sparkles,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';

function timeAgo(ts?: number): string {
  if (!ts) return 'Never';
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export const AdminPanel: React.FC = () => {
  const { careUser, fullHierarchy, allUsers } = useCare();
  const [subTab, setSubTab] = useState<'leaders' | 'structure'>('structure');

  // Structure builder selections
  const [selProject, setSelProject] = useState<string>('');
  const [selArea, setSelArea] = useState<string>('');
  const [selAge, setSelAge] = useState<string>('');
  const [selGroup, setSelGroup] = useState<string>('');
  const [selUnit, setSelUnit] = useState<string>('');

  const [newProjectName, setNewProjectName] = useState('');
  const [newAreaName, setNewAreaName] = useState('');
  const [newAgeName, setNewAgeName] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [newUnitName, setNewUnitName] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  // Auto-select first project so Admin immediately sees its Areas instead of empty columns
  useEffect(() => {
    if (!selProject && fullHierarchy.projects.length > 0) {
      setSelProject(fullHierarchy.projects[0].id);
    } else if (selProject && !fullHierarchy.projects.some((p) => p.id === selProject)) {
      setSelProject(fullHierarchy.projects[0]?.id || '');
      setSelArea('');
      setSelAge('');
      setSelGroup('');
      setSelUnit('');
    }
  }, [fullHierarchy.projects, selProject]);

  const orphanCount = useMemo(() => {
    const clean = sanitizeHierarchy(fullHierarchy);
    return (
      fullHierarchy.areas.length -
      clean.areas.length +
      (fullHierarchy.ages.length - clean.ages.length) +
      (fullHierarchy.groups.length - clean.groups.length) +
      (fullHierarchy.units.length - clean.units.length) +
      (fullHierarchy.members.length - clean.members.length)
    );
  }, [fullHierarchy]);

  // Leader assignment modal/inline state
  const [appointingUid, setAppointingUid] = useState<string | null>(null);
  const [assignLevel, setAssignLevel] = useState<HierarchyLevel>('unit');
  const [assignNodeId, setAssignNodeId] = useState<string>('');

  const filteredAreas = useMemo(
    () => fullHierarchy.areas.filter((a) => a.projectId === selProject),
    [fullHierarchy.areas, selProject]
  );
  const filteredAges = useMemo(
    () => fullHierarchy.ages.filter((a) => a.areaId === selArea),
    [fullHierarchy.ages, selArea]
  );
  const filteredGroups = useMemo(
    () => fullHierarchy.groups.filter((g) => g.ageId === selAge),
    [fullHierarchy.groups, selAge]
  );
  const filteredUnits = useMemo(
    () => fullHierarchy.units.filter((u) => u.groupId === selGroup),
    [fullHierarchy.units, selGroup]
  );
  const filteredMembers = useMemo(
    () => fullHierarchy.members.filter((m) => m.unitId === selUnit),
    [fullHierarchy.members, selUnit]
  );

  const assignableNodes = useMemo(() => {
    if (assignLevel === 'project') {
      return fullHierarchy.projects.map((p) => ({
        id: p.id,
        label: p.name,
        meta: {},
      }));
    }
    if (assignLevel === 'area') {
      return fullHierarchy.areas.map((a) => {
        const p = fullHierarchy.projects.find((x) => x.id === a.projectId)?.name;
        return { id: a.id, label: `${p ? `${p} › ` : ''}${a.name}`, meta: { projectId: a.projectId } };
      });
    }
    if (assignLevel === 'age') {
      return fullHierarchy.ages.map((ag) => {
        const a = fullHierarchy.areas.find((x) => x.id === ag.areaId)?.name;
        return {
          id: ag.id,
          label: `${a ? `${a} › ` : ''}${ag.name}`,
          meta: { projectId: ag.projectId, areaId: ag.areaId },
        };
      });
    }
    if (assignLevel === 'group') {
      return fullHierarchy.groups.map((g) => {
        const ag = fullHierarchy.ages.find((x) => x.id === g.ageId)?.name;
        const a = fullHierarchy.areas.find((x) => x.id === g.areaId)?.name;
        return {
          id: g.id,
          label: `${[a, ag, g.name].filter(Boolean).join(' › ')}`,
          meta: { projectId: g.projectId, areaId: g.areaId, ageId: g.ageId },
        };
      });
    }
    return fullHierarchy.units.map((u) => {
      const g = fullHierarchy.groups.find((x) => x.id === u.groupId)?.name;
      const a = fullHierarchy.areas.find((x) => x.id === u.areaId)?.name;
      return {
        id: u.id,
        label: `${[a, g, u.name].filter(Boolean).join(' › ')}`,
        meta: { projectId: u.projectId, areaId: u.areaId, ageId: u.ageId, groupId: u.groupId },
      };
    });
  }, [assignLevel, fullHierarchy]);

  if (!careUser || careUser.role !== 'admin') return null;

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const projId = await createHierarchyNode('project', { name: 'Nellore' }, careUser.uid);
      const areaId = await createHierarchyNode(
        'area',
        { name: 'Muthukur', projectId: projId },
        careUser.uid
      );
      const ageId = await createHierarchyNode(
        'age',
        { name: 'Adult Male', projectId: projId, areaId },
        careUser.uid
      );
      const grpId = await createHierarchyNode(
        'group',
        { name: 'Group 1', projectId: projId, areaId, ageId },
        careUser.uid
      );
      const u1 = await createHierarchyNode(
        'unit',
        { name: 'Unit 1', projectId: projId, areaId, ageId, groupId: grpId },
        careUser.uid
      );
      const u2 = await createHierarchyNode(
        'unit',
        { name: 'Unit 2', projectId: projId, areaId, ageId, groupId: grpId },
        careUser.uid
      );
      await createMember(
        { name: 'Ravi Kumar', projectId: projId, areaId, ageId, groupId: grpId, unitId: u1 },
        careUser.uid
      );
      await createMember(
        { name: 'Suresh Babu', projectId: projId, areaId, ageId, groupId: grpId, unitId: u1 },
        careUser.uid
      );
      await createMember(
        { name: 'Prasad Rao', projectId: projId, areaId, ageId, groupId: grpId, unitId: u2 },
        careUser.uid
      );
      setSelProject(projId);
      setSelArea(areaId);
      setSelAge(ageId);
      setSelGroup(grpId);
      setSelUnit(u1);
    } finally {
      setSeeding(false);
    }
  };

  const handleAddAssignment = async (target: CareUser) => {
    const node = assignableNodes.find((n) => n.id === assignNodeId) || assignableNodes[0];
    if (!node) return;
    const exists = target.assignments.some(
      (a) => a.level === assignLevel && a.nodeId === node.id
    );
    if (exists) {
      setAppointingUid(null);
      return;
    }
    const nextAssignment: LeaderAssignment = {
      level: assignLevel,
      nodeId: node.id,
      nodeName: node.label,
      ...node.meta,
    };
    await updateUserAccess(target.uid, {
      role: target.role === 'admin' ? 'admin' : 'leader',
      status: 'active',
      assignments: [...target.assignments, nextAssignment],
    });
    setAppointingUid(null);
    setAssignNodeId('');
  };

  const handleRemoveAssignment = async (target: CareUser, idx: number) => {
    const next = target.assignments.filter((_, i) => i !== idx);
    await updateUserAccess(target.uid, {
      assignments: next,
      role: target.role === 'admin' ? 'admin' : next.length > 0 ? 'leader' : 'pending',
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Admin Banner */}
      <div className="care-card rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-2 border-violet-200/80">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-600 to-pink-500 text-white flex items-center justify-center shadow-lg shadow-violet-200">
            <Crown className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-slate-800 flex items-center gap-2">
              Admin Control Center
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-violet-100 text-violet-700 uppercase">
                Admin Only
              </span>
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              Build unlimited Projects → Areas → Ages → Groups → Units → Members &amp; appoint
              Leaders
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-purple-50/90 p-1.5 rounded-2xl">
          <button
            type="button"
            onClick={() => setSubTab('structure')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer ${
              subTab === 'structure'
                ? 'bg-white text-pink-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <FolderTree className="w-4 h-4" />
            Structure ({fullHierarchy.projects.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('leaders')}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer ${
              subTab === 'leaders'
                ? 'bg-white text-violet-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Shield className="w-4 h-4" />
            Leaders &amp; Users ({allUsers.length})
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: UNLIMITED STRUCTURE BUILDER */}
      {subTab === 'structure' && (
        <div className="space-y-4">
          {orphanCount > 0 && (
            <div className="care-card rounded-3xl p-4 bg-rose-50/90 border border-rose-200 flex flex-col sm:flex-row items-center justify-between gap-3">
              <p className="text-xs font-bold text-rose-700">
                Found {orphanCount} orphaned item(s) from previously deleted parents (already hidden
                from Dashboard).
              </p>
              <button
                type="button"
                disabled={cleaning}
                onClick={async () => {
                  setCleaning(true);
                  try {
                    await cleanupOrphanedHierarchy(fullHierarchy);
                  } finally {
                    setCleaning(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                {cleaning ? 'Cleaning...' : 'Delete Orphaned Items'}
              </button>
            </div>
          )}
          {fullHierarchy.projects.length === 0 && (
            <div className="care-card rounded-3xl p-6 bg-gradient-to-r from-pink-50 via-purple-50 to-sky-50 border-2 border-dashed border-pink-300 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-pink-500" />
                  Quick Start: Create Sample Nellore Structure
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Automatically creates Nellore → Muthukur → Adult Male → Group 1 → Unit 1 &amp; 2
                  with sample members so you can test right away!
                </p>
              </div>
              <button
                type="button"
                onClick={handleSeedDemo}
                disabled={seeding}
                className="care-btn-primary px-5 py-2.5 rounded-2xl text-xs font-extrabold text-white shrink-0 cursor-pointer disabled:opacity-60"
              >
                {seeding ? 'Creating...' : 'Create Sample Nellore'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {/* 1. Projects */}
            <HierarchyColumn
              title="1. Projects"
              subtitle="e.g. Nellore"
              accent="from-pink-500 to-rose-500"
              items={fullHierarchy.projects}
              selectedId={selProject}
              onSelect={(id) => {
                setSelProject(id);
                setSelArea('');
                setSelAge('');
                setSelGroup('');
                setSelUnit('');
              }}
              inputValue={newProjectName}
              onInputChange={setNewProjectName}
              placeholder="New Project (e.g. Nellore)"
              canAdd={true}
              onAdd={async () => {
                if (!newProjectName.trim()) return;
                const id = await createHierarchyNode(
                  'project',
                  { name: newProjectName.trim() },
                  careUser.uid
                );
                setNewProjectName('');
                setSelProject(id);
              }}
              onDelete={(id) => deleteHierarchyNode('project', id)}
            />

            {/* 2. Areas */}
            <HierarchyColumn
              title="2. Areas / Locations"
              subtitle="e.g. Muthukur"
              accent="from-violet-500 to-purple-500"
              items={filteredAreas}
              selectedId={selArea}
              onSelect={(id) => {
                setSelArea(id);
                setSelAge('');
                setSelGroup('');
                setSelUnit('');
              }}
              inputValue={newAreaName}
              onInputChange={setNewAreaName}
              placeholder={selProject ? 'New Area (e.g. Muthukur)' : 'Select a Project first'}
              canAdd={Boolean(selProject)}
              onAdd={async () => {
                if (!selProject || !newAreaName.trim()) return;
                const id = await createHierarchyNode(
                  'area',
                  { name: newAreaName.trim(), projectId: selProject },
                  careUser.uid
                );
                setNewAreaName('');
                setSelArea(id);
              }}
              onDelete={(id) => deleteHierarchyNode('area', id)}
            />

            {/* 3. Age Groups */}
            <HierarchyColumn
              title="3. Age / Categories"
              subtitle="e.g. Adult Male"
              accent="from-blue-500 to-indigo-500"
              items={filteredAges}
              selectedId={selAge}
              onSelect={(id) => {
                setSelAge(id);
                setSelGroup('');
                setSelUnit('');
              }}
              inputValue={newAgeName}
              onInputChange={setNewAgeName}
              placeholder={selArea ? 'New Age (e.g. Adult Male)' : 'Select an Area first'}
              canAdd={Boolean(selArea)}
              onAdd={async () => {
                if (!selProject || !selArea || !newAgeName.trim()) return;
                const id = await createHierarchyNode(
                  'age',
                  { name: newAgeName.trim(), projectId: selProject, areaId: selArea },
                  careUser.uid
                );
                setNewAgeName('');
                setSelAge(id);
              }}
              onDelete={(id) => deleteHierarchyNode('age', id)}
            />

            {/* 4. Groups */}
            <HierarchyColumn
              title="4. Groups"
              subtitle="Unlimited Groups"
              accent="from-amber-500 to-orange-500"
              items={filteredGroups}
              selectedId={selGroup}
              onSelect={(id) => {
                setSelGroup(id);
                setSelUnit('');
              }}
              inputValue={newGroupName}
              onInputChange={setNewGroupName}
              placeholder={selAge ? 'New Group name' : 'Select an Age first'}
              canAdd={Boolean(selAge)}
              onAdd={async () => {
                if (!selProject || !selArea || !selAge || !newGroupName.trim()) return;
                const id = await createHierarchyNode(
                  'group',
                  {
                    name: newGroupName.trim(),
                    projectId: selProject,
                    areaId: selArea,
                    ageId: selAge,
                  },
                  careUser.uid
                );
                setNewGroupName('');
                setSelGroup(id);
              }}
              onDelete={(id) => deleteHierarchyNode('group', id)}
            />

            {/* 5. Units */}
            <HierarchyColumn
              title="5. Units"
              subtitle="Unlimited Units"
              accent="from-emerald-500 to-teal-500"
              items={filteredUnits}
              selectedId={selUnit}
              onSelect={(id) => setSelUnit(id)}
              inputValue={newUnitName}
              onInputChange={setNewUnitName}
              placeholder={selGroup ? 'New Unit name' : 'Select a Group first'}
              canAdd={Boolean(selGroup)}
              onAdd={async () => {
                if (!selProject || !selArea || !selAge || !selGroup || !newUnitName.trim()) return;
                const id = await createHierarchyNode(
                  'unit',
                  {
                    name: newUnitName.trim(),
                    projectId: selProject,
                    areaId: selArea,
                    ageId: selAge,
                    groupId: selGroup,
                  },
                  careUser.uid
                );
                setNewUnitName('');
                setSelUnit(id);
              }}
              onDelete={(id) => deleteHierarchyNode('unit', id)}
            />

            {/* 6. Members */}
            <div className="care-card rounded-3xl p-4 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-pink-500" />
                    6. Members
                  </h3>
                  <p className="text-[11px] text-slate-400">Inside selected Unit</p>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-pink-50 text-pink-600 text-[11px] font-extrabold">
                  {filteredMembers.length}
                </span>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!selUnit || !newMemberName.trim()) return;
                  await createMember(
                    {
                      name: newMemberName.trim(),
                      projectId: selProject,
                      areaId: selArea,
                      ageId: selAge,
                      groupId: selGroup,
                      unitId: selUnit,
                    },
                    careUser.uid
                  );
                  setNewMemberName('');
                }}
                className="flex gap-1.5 mb-3"
              >
                <input
                  type="text"
                  disabled={!selUnit}
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  placeholder={selUnit ? 'Add member name...' : 'Select a Unit first'}
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-pink-400 disabled:bg-slate-50"
                />
                <button
                  type="submit"
                  disabled={!selUnit || !newMemberName.trim()}
                  className="px-3 py-2 rounded-xl bg-gradient-to-r from-pink-500 to-violet-500 text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>

              <div className="space-y-1.5 max-h-56 overflow-y-auto care-scroll pr-1">
                {filteredMembers.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-white border border-purple-50 text-xs font-bold text-slate-700"
                  >
                    <span className="truncate">{m.name}</span>
                  </div>
                ))}
                {selUnit && filteredMembers.length === 0 && (
                  <p className="text-xs text-slate-400 text-center py-4">No members yet</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: LEADERS & PERMISSIONS */}
      {subTab === 'leaders' && (
        <div className="space-y-3">
          {allUsers.map((u) => {
            const isSelf = u.uid === careUser.uid;
            const isAppointing = appointingUid === u.uid;

            return (
              <div key={u.uid} className="care-card rounded-3xl p-4 sm:p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {u.photoURL ? (
                      <img
                        src={u.photoURL}
                        alt={u.displayName}
                        className="w-11 h-11 rounded-2xl object-cover border-2 border-white shadow-sm"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-pink-500 to-violet-500 text-white font-extrabold flex items-center justify-center shadow-sm">
                        {(u.displayName || 'U').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-extrabold text-slate-800 truncate">
                          {u.displayName}
                        </p>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                            u.role === 'admin'
                              ? 'bg-violet-100 text-violet-700'
                              : u.role === 'leader'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-amber-100 text-amber-700'
                          }`}
                        >
                          {u.role}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            u.status === 'active'
                              ? 'bg-sky-50 text-sky-700'
                              : 'bg-rose-50 text-rose-600'
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          {u.status === 'active' ? `Active · ${timeAgo(u.lastActiveAt)}` : 'Inactive'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate">{u.email}</p>
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Can Add Members Toggle */}
                    <button
                      type="button"
                      disabled={u.role === 'admin'}
                      onClick={() =>
                        updateUserAccess(u.uid, { canAddMembers: !u.canAddMembers })
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-60 ${
                        u.canAddMembers || u.role === 'admin'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-white border-slate-200 text-slate-500 hover:border-emerald-200'
                      }`}
                    >
                      {u.canAddMembers || u.role === 'admin'
                        ? '✓ Can Add Members'
                        : '+ Allow Add Members'}
                    </button>

                    {/* Appoint Scope */}
                    <button
                      type="button"
                      onClick={() => {
                        setAppointingUid(isAppointing ? null : u.uid);
                        setAssignLevel('unit');
                        setAssignNodeId('');
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-pink-50 border border-pink-200 text-pink-700 hover:bg-pink-100 flex items-center gap-1 cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Appoint Leader
                    </button>

                    {!isSelf && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            updateUserAccess(u.uid, {
                              status: u.status === 'active' ? 'inactive' : 'active',
                            })
                          }
                          className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-600 hover:border-rose-300 hover:text-rose-600 cursor-pointer"
                        >
                          {u.status === 'active' ? 'Suspend' : 'Activate'}
                        </button>
                        {u.role === 'leader' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateUserAccess(u.uid, {
                                role: 'pending',
                                assignments: [],
                                canAddMembers: false,
                              })
                            }
                            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100 flex items-center gap-1 cursor-pointer"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                            Remove Leader
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Assigned Scopes Badges */}
                {u.assignments?.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-purple-50">
                    {u.assignments.map((a, i) => (
                      <span
                        key={`${a.level}-${a.nodeId}-${i}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-gradient-to-r from-violet-50 to-pink-50 border border-purple-100 text-xs font-bold text-violet-800"
                      >
                        <Building2 className="w-3 h-3 text-pink-500" />
                        <span className="uppercase text-[10px] text-pink-600">
                          {LEVEL_LABELS[a.level].singular}:
                        </span>
                        {a.nodeName}
                        <button
                          type="button"
                          onClick={() => handleRemoveAssignment(u, i)}
                          className="ml-1 p-0.5 rounded-full hover:bg-rose-100 text-rose-500 cursor-pointer"
                          title="Remove assignment"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Inline Appoint Form */}
                {isAppointing && (
                  <div className="p-3.5 rounded-2xl bg-purple-50/70 border border-purple-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 animate-pop">
                    <select
                      value={assignLevel}
                      onChange={(e) => {
                        setAssignLevel(e.target.value as HierarchyLevel);
                        setAssignNodeId('');
                      }}
                      className="px-3 py-2 rounded-xl bg-white border border-purple-200 text-xs font-bold text-slate-700 outline-none"
                    >
                      <option value="project">Project Leader (e.g. Nellore)</option>
                      <option value="area">Area Leader (e.g. Muthukur)</option>
                      <option value="age">Age Leader (e.g. Adult Male)</option>
                      <option value="group">Group Leader</option>
                      <option value="unit">Unit Leader</option>
                    </select>

                    <select
                      value={assignNodeId || assignableNodes[0]?.id || ''}
                      onChange={(e) => setAssignNodeId(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-xl bg-white border border-purple-200 text-xs font-bold text-slate-700 outline-none"
                    >
                      {assignableNodes.length === 0 ? (
                        <option value="">No items created at this level yet</option>
                      ) : (
                        assignableNodes.map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.label}
                          </option>
                        ))
                      )}
                    </select>

                    <button
                      type="button"
                      disabled={assignableNodes.length === 0}
                      onClick={() => handleAddAssignment(u)}
                      className="care-btn-primary px-4 py-2 rounded-xl text-xs font-extrabold text-white flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Save Appointment
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface HierarchyColumnProps {
  title: string;
  subtitle: string;
  accent: string;
  items: { id: string; name: string }[];
  selectedId: string;
  onSelect: (id: string) => void;
  inputValue: string;
  onInputChange: (v: string) => void;
  placeholder: string;
  canAdd: boolean;
  onAdd: () => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const HierarchyColumn: React.FC<HierarchyColumnProps> = ({
  title,
  subtitle,
  accent,
  items,
  selectedId,
  onSelect,
  inputValue,
  onInputChange,
  placeholder,
  canAdd,
  onAdd,
  onDelete,
}) => {
  return (
    <div className="care-card rounded-3xl p-4 flex flex-col">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-800">{title}</h3>
          <p className="text-[11px] text-slate-400">{subtitle}</p>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-purple-50 text-violet-600 text-[11px] font-extrabold">
          {items.length}
        </span>
      </div>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await onAdd();
        }}
        className="flex gap-1.5 mb-3"
      >
        <input
          type="text"
          disabled={!canAdd}
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-pink-400 disabled:bg-slate-50"
        />
        <button
          type="submit"
          disabled={!canAdd || !inputValue.trim()}
          className={`px-3 py-2 rounded-xl bg-gradient-to-r ${accent} text-white text-xs font-bold disabled:opacity-40 cursor-pointer`}
        >
          <Plus className="w-4 h-4" />
        </button>
      </form>

      <div className="space-y-1.5 max-h-56 overflow-y-auto care-scroll pr-1">
        {items.map((item) => {
          const active = item.id === selectedId;
          return (
            <div
              key={item.id}
              onClick={() => onSelect(item.id)}
              className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                active
                  ? `bg-gradient-to-r ${accent} text-white shadow-sm`
                  : 'bg-white border border-purple-50 text-slate-700 hover:border-pink-200'
              }`}
            >
              <span className="truncate">{item.name}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (window.confirm(`Delete "${item.name}"?`)) {
                    onDelete(item.id);
                  }
                }}
                className={`p-1 rounded-lg transition-colors cursor-pointer ${
                  active ? 'hover:bg-white/20 text-white' : 'text-slate-300 hover:text-rose-500'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
        {canAdd && items.length === 0 && (
          <p className="text-xs text-slate-400 text-center py-4">Add one above</p>
        )}
      </div>
    </div>
  );
};
