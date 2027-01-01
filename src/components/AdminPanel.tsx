import React, { useEffect, useMemo, useState } from 'react';
import { useCare } from '../context/CareContext';
import { CuteSelect } from './CuteSelect';
import { DriveSettingsPanel } from './DriveSettingsPanel';
import { RecommendationReviewModal } from './RecommendationReviewModal';
import { GlobalInputWindowCard, LeaderInputWindowRow } from './InputWindowControl';
import { MemberSearchPicker } from './MemberSearchPicker';
import { LifeNumberAccessModal } from './LifeNumberAccessModal';
import {
  createHierarchyNode,
  createMember,
  permanentDeleteFromTrash,
  removeUserAccount,
  renameHierarchyNode,
  restoreFromTrash,
  shiftMembersToUnit,
  softDeleteHierarchyNode,
  softDeleteMembers,
  syncMemberInAcademyRoster,
  updateMember,
  updateUserAccess,
} from '../services/careService';
import {
  LEVEL_LABELS,
  type CareUser,
  type HierarchyLevel,
  type LeaderAssignment,
  type Member,
  type PositionRecommendation,
  type UnitNode,
} from '../types/care';
import { ConfirmDialog } from './ConfirmDialog';
import { ShiftMembersModal } from './ShiftMembersModal';
import {
  CANONICAL_AGES,
  getAgeOrderIndex,
  getAgeShortCode,
  getGroupOrderIndex,
  getGroupShortCode,
  getNextMemberOrder,
  getNumberAndCustomName,
  getUnitOrderIndex,
  getUnitShortCode,
  stripPrefixNum,
} from '../utils/ordering';
import {
  ArrowRightLeft,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Crown,
  Edit3,
  FolderTree,
  HardDrive,
  Plus,
  RotateCcw,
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

export type AdminSubTab = 'structure' | 'leaders' | 'requests' | 'trash' | 'drive';

interface AdminPanelProps {
  requestedSubTab?: { tab: AdminSubTab; ts: number } | null;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ requestedSubTab }) => {
  const { careUser, fullHierarchy, allUsers, pendingRecs, globalInputRule } = useCare();
  const [reviewingRec, setReviewingRec] = useState<PositionRecommendation | null>(null);
  const [lifeAccessTarget, setLifeAccessTarget] = useState<CareUser | null>(null);
  const [subTab, setSubTabState] = useState<AdminSubTab>(() => {
    try {
      const saved = localStorage.getItem('care_admin_subtab');
      if (saved === 'structure' || saved === 'leaders' || saved === 'requests' || saved === 'trash' || saved === 'drive') {
        return saved;
      }
    } catch {}
    return 'structure';
  });

  useEffect(() => {
    if (requestedSubTab?.tab) {
      setSubTabState(requestedSubTab.tab);
      try {
        localStorage.setItem('care_admin_subtab', requestedSubTab.tab);
      } catch {}
    }
  }, [requestedSubTab?.ts, requestedSubTab?.tab]);

  const setSubTab = (next: AdminSubTab) => {
    setSubTabState(next);
    try {
      localStorage.setItem('care_admin_subtab', next);
    } catch {}
  };

  // Active (non-deleted) hierarchy
  const activeProjects = useMemo(
    () => fullHierarchy.projects.filter((p) => !p.deleted),
    [fullHierarchy.projects]
  );
  const activeAreas = useMemo(
    () => fullHierarchy.areas.filter((a) => !a.deleted),
    [fullHierarchy.areas]
  );
  const activeAges = useMemo(
    () => fullHierarchy.ages.filter((a) => !a.deleted),
    [fullHierarchy.ages]
  );
  const activeGroups = useMemo(
    () => fullHierarchy.groups.filter((g) => !g.deleted),
    [fullHierarchy.groups]
  );
  const activeUnits = useMemo(
    () => fullHierarchy.units.filter((u) => !u.deleted),
    [fullHierarchy.units]
  );
  const activeMembers = useMemo(
    () => fullHierarchy.members.filter((m) => !m.deleted),
    [fullHierarchy.members]
  );

  // Trash items across all collections
  const trashedItems = useMemo(() => {
    const list: {
      level: HierarchyLevel | 'member';
      typeLabel: string;
      id: string;
      name: string;
      deletedAt?: number;
      badgeCls: string;
    }[] = [];

    fullHierarchy.projects
      .filter((x) => x.deleted)
      .forEach((x) =>
        list.push({
          level: 'project',
          typeLabel: 'Main Zion',
          id: x.id,
          name: x.name,
          deletedAt: x.deletedAt,
          badgeCls: 'bg-pink-100 border border-pink-400 text-pink-800',
        })
      );
    fullHierarchy.areas
      .filter((x) => x.deleted)
      .forEach((x) =>
        list.push({
          level: 'area',
          typeLabel: 'Zion',
          id: x.id,
          name: x.name,
          deletedAt: x.deletedAt,
          badgeCls: 'bg-violet-100 border border-violet-400 text-violet-800',
        })
      );
    fullHierarchy.ages
      .filter((x) => x.deleted)
      .forEach((x) =>
        list.push({
          level: 'age',
          typeLabel: 'Age',
          id: x.id,
          name: x.name,
          deletedAt: x.deletedAt,
          badgeCls: 'bg-sky-100 border border-sky-400 text-sky-800',
        })
      );
    fullHierarchy.groups
      .filter((x) => x.deleted)
      .forEach((x) =>
        list.push({
          level: 'group',
          typeLabel: 'Group',
          id: x.id,
          name: x.name,
          deletedAt: x.deletedAt,
          badgeCls: 'bg-amber-100 border border-amber-400 text-amber-900',
        })
      );
    fullHierarchy.units
      .filter((x) => x.deleted)
      .forEach((x) =>
        list.push({
          level: 'unit',
          typeLabel: 'Unit',
          id: x.id,
          name: x.name,
          deletedAt: x.deletedAt,
          badgeCls: 'bg-emerald-100 border border-emerald-500 text-emerald-800',
        })
      );
    fullHierarchy.members
      .filter((x) => x.deleted)
      .forEach((x) =>
        list.push({
          level: 'member',
          typeLabel: 'Member',
          id: x.id,
          name: x.name,
          deletedAt: x.deletedAt,
          badgeCls: 'bg-rose-100 border border-rose-400 text-rose-800',
        })
      );

    return list.sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
  }, [fullHierarchy]);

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

  // Member inline edit + multi-select + shift in Admin column 6
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editingMemberName, setEditingMemberName] = useState('');
  const [editingMemberOrder, setEditingMemberOrder] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<Set<string>>(new Set());
  const [shiftTargets, setShiftTargets] = useState<Member[]>([]);

  // Confirm Dialog state
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  }>({
    open: false,
    title: 'Confirm?',
    message: '',
    confirmLabel: 'Confirm',
    onConfirm: async () => {},
  });

  // Auto-select first active project
  useEffect(() => {
    if (!selProject && activeProjects.length > 0) {
      setSelProject(activeProjects[0].id);
    } else if (selProject && !activeProjects.some((p) => p.id === selProject)) {
      setSelProject(activeProjects[0]?.id || '');
      setSelArea('');
      setSelAge('');
      setSelGroup('');
      setSelUnit('');
    }
  }, [activeProjects, selProject]);

  // Leader assignment inline cascading state (super fast & phone-friendly!)
  const [appointingUid, setAppointingUid] = useState<string | null>(null);
  const [expandedUserUid, setExpandedUserUid] = useState<string | null>(null);
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | 'pending' | 'member' | 'staff'>('all');
  const [userSortBy, setUserSortBy] = useState<'name_asc' | 'name_desc' | 'active_desc' | 'joined_desc' | 'role'>('name_asc');
  const [userSearch, setUserSearch] = useState('');
  const [assignLevel, setAssignLevel] = useState<HierarchyLevel>('unit');
  const [assignProjId, setAssignProjId] = useState<string>('');
  const [assignAreaId, setAssignAreaId] = useState<string>('');
  const [assignAgeId, setAssignAgeId] = useState<string>('');
  const [assignGroupId, setAssignGroupId] = useState<string>('');
  const [assignUnitId, setAssignUnitId] = useState<string>('');
  const [assignSaving, setAssignSaving] = useState(false);

  // Derived cascading lists (always valid, max 10–11 items per step instead of 3,300!)
  const effAssignProjId = useMemo(
    () => (activeProjects.some((p) => p.id === assignProjId) ? assignProjId : activeProjects[0]?.id || ''),
    [activeProjects, assignProjId]
  );
  const assignAreaOpts = useMemo(
    () => activeAreas.filter((a) => a.projectId === effAssignProjId),
    [activeAreas, effAssignProjId]
  );
  const effAssignAreaId = useMemo(
    () => (assignAreaOpts.some((a) => a.id === assignAreaId) ? assignAreaId : assignAreaOpts[0]?.id || ''),
    [assignAreaOpts, assignAreaId]
  );
  const assignAgeOpts = useMemo(
    () => activeAges.filter((ag) => ag.areaId === effAssignAreaId),
    [activeAges, effAssignAreaId]
  );
  const effAssignAgeId = useMemo(
    () => (assignAgeOpts.some((ag) => ag.id === assignAgeId) ? assignAgeId : assignAgeOpts[0]?.id || ''),
    [assignAgeOpts, assignAgeId]
  );
  const assignGroupOpts = useMemo(
    () => activeGroups.filter((g) => g.ageId === effAssignAgeId),
    [activeGroups, effAssignAgeId]
  );
  const effAssignGroupId = useMemo(
    () => (assignGroupOpts.some((g) => g.id === assignGroupId) ? assignGroupId : assignGroupOpts[0]?.id || ''),
    [assignGroupOpts, assignGroupId]
  );
  const assignUnitOpts = useMemo(
    () => activeUnits.filter((u) => u.groupId === effAssignGroupId),
    [activeUnits, effAssignGroupId]
  );
  const effAssignUnitId = useMemo(
    () => (assignUnitOpts.some((u) => u.id === assignUnitId) ? assignUnitId : assignUnitOpts[0]?.id || ''),
    [assignUnitOpts, assignUnitId]
  );

  // Resolved appointment target for preview & saving
  const resolvedAssignment = useMemo<{
    nodeId: string;
    nodeName: string;
    meta: Partial<LeaderAssignment>;
  } | null>(() => {
    const p = activeProjects.find((x) => x.id === effAssignProjId);
    const a = assignAreaOpts.find((x) => x.id === effAssignAreaId);
    const ag = assignAgeOpts.find((x) => x.id === effAssignAgeId);
    const g = assignGroupOpts.find((x) => x.id === effAssignGroupId);
    const u = assignUnitOpts.find((x) => x.id === effAssignUnitId);

    if (assignLevel === 'project') {
      if (!p) return null;
      return { nodeId: p.id, nodeName: p.name, meta: {} };
    }
    if (assignLevel === 'area') {
      if (!a) return null;
      return { nodeId: a.id, nodeName: a.name, meta: { projectId: a.projectId } };
    }
    if (assignLevel === 'age') {
      if (!ag) return null;
      const code = getAgeShortCode(ag);
      return {
        nodeId: ag.id,
        nodeName: a ? `${code} · ${a.name}` : code,
        meta: { projectId: ag.projectId, areaId: ag.areaId },
      };
    }
    if (assignLevel === 'group') {
      if (!g) return null;
      const gInfo = getNumberAndCustomName(g, 'group');
      return {
        nodeId: g.id,
        nodeName: [gInfo.customName ? `G${gInfo.num} (${gInfo.customName})` : `G${gInfo.num}`, ag ? getAgeShortCode(ag) : '', a?.name]
          .filter(Boolean)
          .join(' · '),
        meta: { projectId: g.projectId, areaId: g.areaId, ageId: g.ageId },
      };
    }
    if (!u) return null;
    const uInfo = getNumberAndCustomName(u, 'unit');
    const gInfo = g ? getNumberAndCustomName(g, 'group') : null;
    return {
      nodeId: u.id,
      nodeName: [
        uInfo.customName ? `U${uInfo.num} (${uInfo.customName})` : `U${uInfo.num}`,
        gInfo ? `G${gInfo.num}` : '',
        ag ? getAgeShortCode(ag) : '',
        a?.name,
      ]
        .filter(Boolean)
        .join(' · '),
      meta: { projectId: u.projectId, areaId: u.areaId, ageId: u.ageId, groupId: u.groupId },
    };
  }, [
    assignLevel,
    activeProjects,
    assignAreaOpts,
    assignAgeOpts,
    assignGroupOpts,
    assignUnitOpts,
    effAssignProjId,
    effAssignAreaId,
    effAssignAgeId,
    effAssignGroupId,
    effAssignUnitId,
  ]);

  const filteredAreas = useMemo(
    () => activeAreas.filter((a) => a.projectId === selProject),
    [activeAreas, selProject]
  );
  const filteredAges = useMemo(
    () => activeAges.filter((a) => a.areaId === selArea),
    [activeAges, selArea]
  );
  const filteredGroups = useMemo(
    () => activeGroups.filter((g) => g.ageId === selAge),
    [activeGroups, selAge]
  );
  const filteredUnits = useMemo(
    () => activeUnits.filter((u) => u.groupId === selGroup),
    [activeUnits, selGroup]
  );
  const filteredMembers = useMemo(
    () => activeMembers.filter((m) => m.unitId === selUnit),
    [activeMembers, selUnit]
  );

  if (!careUser || careUser.role !== 'admin') return null;

  const askConfirm = (
    title: string,
    message: string,
    confirmLabel: string,
    action: () => Promise<void>
  ) => {
    setConfirmState({
      open: true,
      title,
      message,
      confirmLabel,
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, open: false }));
        await action();
      },
    });
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const projId = await createHierarchyNode('project', { name: 'Nellore' }, careUser.uid);
      const areaId = await createHierarchyNode(
        'area',
        { name: 'Muthukur', projectId: projId },
        careUser.uid
      );
      setSelProject(projId);
      setSelArea(areaId);
    } finally {
      setSeeding(false);
    }
  };

  const handleAddAssignment = async (target: CareUser) => {
    if (!resolvedAssignment || assignSaving) return;
    const currentAssignments = target.assignments || [];
    const exists = currentAssignments.some(
      (a) => a.level === assignLevel && a.nodeId === resolvedAssignment.nodeId
    );
    if (exists) {
      setAppointingUid(null);
      return;
    }
    setAssignSaving(true);
    try {
      const nextAssignment: LeaderAssignment = {
        level: assignLevel,
        nodeId: resolvedAssignment.nodeId,
        nodeName: resolvedAssignment.nodeName,
        ...resolvedAssignment.meta,
      };
      await updateUserAccess(target.uid, {
        role: target.role === 'admin' ? 'admin' : 'leader',
        status: 'active',
        assignments: [...currentAssignments, nextAssignment],
      });
      setAppointingUid(null);
    } finally {
      setAssignSaving(false);
    }
  };

  const handleRemoveAssignment = async (target: CareUser, idx: number) => {
    const next = (target.assignments || []).filter((_, i) => i !== idx);
    await updateUserAccess(target.uid, {
      assignments: next,
      role:
        target.role === 'admin'
          ? 'admin'
          : next.length > 0
          ? 'leader'
          : target.linkedMemberId
          ? 'member'
          : 'pending',
    });
  };

  const toggleMemberSelect = (id: string) => {
    setSelectedMemberIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Admin Banner */}
      <div className="care-card rounded-3xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-2 border-violet-200/80">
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
              Add, Edit, Appoint Leaders &amp; manage Trash (Members are always safe!)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-purple-50/90 p-1.5 rounded-2xl">
          <button
            type="button"
            onClick={() => setSubTab('structure')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer ${
              subTab === 'structure'
                ? 'bg-white text-pink-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <FolderTree className="w-4 h-4" />
            Structure ({activeProjects.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('leaders')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer ${
              subTab === 'leaders'
                ? 'bg-white text-violet-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Shield className="w-4 h-4" />
            Users &amp; Leaders ({allUsers.length})
            {allUsers.some((u) => u.role === 'pending') && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500 text-white tabular-nums">
                {allUsers.filter((u) => u.role === 'pending').length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('requests')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer ${
              subTab === 'requests'
                ? 'bg-white text-amber-800 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <span>Requests</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                pendingRecs.length > 0
                  ? 'bg-rose-600 text-white animate-pulse'
                  : 'bg-slate-200 text-slate-600'
              }`}
            >
              {pendingRecs.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('trash')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer ${
              subTab === 'trash'
                ? 'bg-white text-rose-600 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Trash2 className="w-4 h-4" />
            Trash ({trashedItems.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('drive')}
            className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 cursor-pointer ${
              subTab === 'drive'
                ? 'bg-white text-emerald-700 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <HardDrive className="w-4 h-4" />
            Drive Storage
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: UNLIMITED STRUCTURE BUILDER */}
      {subTab === 'structure' && (
        <div className="space-y-4">
          {activeProjects.length === 0 && (
            <div className="care-card rounded-3xl p-6 bg-gradient-to-r from-pink-50 via-purple-50 to-sky-50 border-2 border-dashed border-pink-300 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-pink-500" />
                  Quick Start: Create Sample Nellore Main Zion
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Creates Nellore → Muthukur with all 10 default Age categories automatically!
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

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6 gap-4">
            {/* 1. Main Zions */}
            <HierarchyColumn
              title="1. Main Zions"
              subtitle="e.g. Nellore"
              accent="from-pink-500 to-rose-500"
              items={activeProjects}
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
              placeholder="New Main Zion (e.g. Nellore)"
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
              onRename={(id, nextName) => renameHierarchyNode('project', id, nextName)}
              onDelete={(item) =>
                askConfirm(
                  'Confirm?',
                  `Move Main Zion "${item.name}" to Trash? (Members will NOT be deleted.)`,
                  'Move to Trash',
                  () => softDeleteHierarchyNode('project', item.id, careUser.uid)
                )
              }
            />

            {/* 2. Zions */}
            <HierarchyColumn
              title="2. Zions"
              subtitle="Auto-adds 10 Ages (10 Groups · 3 Units)"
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
              placeholder={selProject ? 'New Zion (e.g. Muthukur)' : 'Select a Main Zion first'}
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
              onRename={(id, nextName) => renameHierarchyNode('area', id, nextName)}
              onDelete={(item) =>
                askConfirm(
                  'Confirm?',
                  `Move Zion "${item.name}" to Trash? (Members will NOT be deleted.)`,
                  'Move to Trash',
                  () => softDeleteHierarchyNode('area', item.id, careUser.uid)
                )
              }
            />

            {/* 3. Age Groups */}
            <HierarchyColumn
              title="3. Age / Categories"
              subtitle="Auto-adds 10 Groups (3 Units each)"
              accent="from-blue-500 to-indigo-500"
              items={filteredAges}
              codeKind="age"
              selectedId={selAge}
              onSelect={(id) => {
                setSelAge(id);
                setSelGroup('');
                setSelUnit('');
              }}
              inputValue={newAgeName}
              onInputChange={setNewAgeName}
              placeholder={selArea ? 'Add extra Age category' : 'Select a Zion first'}
              canAdd={Boolean(selArea)}
              onAdd={async () => {
                if (!selProject || !selArea || !newAgeName.trim()) return;
                const name = newAgeName.trim();
                const derivedIdx = getAgeOrderIndex({ name });
                const orderIndex = derivedIdx < 900 ? derivedIdx : filteredAges.length + 1;
                const code = getAgeShortCode({ name });
                const id = await createHierarchyNode(
                  'age',
                  { name, code, orderIndex, projectId: selProject, areaId: selArea },
                  careUser.uid
                );
                setNewAgeName('');
                setSelAge(id);
              }}
              onRename={(id, nextName) => renameHierarchyNode('age', id, nextName)}
              onDelete={(item) =>
                askConfirm(
                  'Confirm?',
                  `Move Age "${item.name}" to Trash? (Members will NOT be deleted.)`,
                  'Move to Trash',
                  () => softDeleteHierarchyNode('age', item.id, careUser.uid)
                )
              }
            />

            {/* 4. Groups */}
            <HierarchyColumn
              title="4. Groups"
              subtitle="10 defaults · Auto-adds 3 Units"
              accent="from-amber-500 to-orange-500"
              items={filteredGroups}
              codeKind="group"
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
                const name = newGroupName.trim();
                const maxIdx = filteredGroups.reduce((m, g) => Math.max(m, getGroupOrderIndex(g) < 900 ? getGroupOrderIndex(g) : 0), 0);
                const nextIdx = maxIdx + 1;
                const code = `G${nextIdx}`;
                const id = await createHierarchyNode(
                  'group',
                  {
                    name,
                    code,
                    orderIndex: nextIdx,
                    projectId: selProject,
                    areaId: selArea,
                    ageId: selAge,
                  },
                  careUser.uid
                );
                setNewGroupName('');
                setSelGroup(id);
              }}
              onRename={(id, nextName, identity) =>
                renameHierarchyNode('group', id, nextName, identity)
              }
              onDelete={(item) =>
                askConfirm(
                  'Confirm?',
                  `Move Group "${item.name}" to Trash? (Members will NOT be deleted.)`,
                  'Move to Trash',
                  () => softDeleteHierarchyNode('group', item.id, careUser.uid)
                )
              }
            />

            {/* 5. Units */}
            <HierarchyColumn
              title="5. Units"
              subtitle="Unlimited Units"
              accent="from-emerald-500 to-teal-500"
              items={filteredUnits}
              codeKind="unit"
              selectedId={selUnit}
              onSelect={(id) => {
                setSelUnit(id);
                setSelectedMemberIds(new Set());
              }}
              inputValue={newUnitName}
              onInputChange={setNewUnitName}
              placeholder={selGroup ? 'New Unit name' : 'Select a Group first'}
              canAdd={Boolean(selGroup)}
              onAdd={async () => {
                if (!selProject || !selArea || !selAge || !selGroup || !newUnitName.trim()) return;
                const name = newUnitName.trim();
                const maxIdx = filteredUnits.reduce((m, u) => Math.max(m, getUnitOrderIndex(u) < 900 ? getUnitOrderIndex(u) : 0), 0);
                const nextIdx = maxIdx + 1;
                const code = `U${nextIdx}`;
                const id = await createHierarchyNode(
                  'unit',
                  {
                    name,
                    code,
                    orderIndex: nextIdx,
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
              onRename={(id, nextName, identity) =>
                renameHierarchyNode('unit', id, nextName, identity)
              }
              onDelete={(item) =>
                askConfirm(
                  'Confirm?',
                  `Move Unit "${item.name}" to Trash? (Members will NOT be deleted.)`,
                  'Move to Trash',
                  () => softDeleteHierarchyNode('unit', item.id, careUser.uid)
                )
              }
            />

            {/* 6. Members (with Edit + Multi-Select Delete + Confirm) */}
            <div className="care-card rounded-3xl p-4 flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-pink-500" />
                    6. Members
                  </h3>
                  <p className="text-[11px] text-slate-400">Select names to edit or move to Trash</p>
                </div>
                <div className="flex items-center gap-1.5">
                  {selectedMemberIds.size > 0 && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setShiftTargets(
                            filteredMembers.filter((m) => selectedMemberIds.has(m.id))
                          )
                        }
                        className="px-2 py-1 rounded-lg bg-sky-500 text-white text-[10px] font-extrabold flex items-center gap-1 cursor-pointer"
                        title="Shift selected members"
                      >
                        <ArrowRightLeft className="w-3 h-3" />
                        Shift ({selectedMemberIds.size})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const ids = Array.from(selectedMemberIds);
                          askConfirm(
                            'Confirm?',
                            `Move ${ids.length} selected member(s) to Trash?`,
                            'Move to Trash',
                            async () => {
                              await softDeleteMembers(ids, careUser.uid);
                              setSelectedMemberIds(new Set());
                            }
                          );
                        }}
                        className="px-2 py-1 rounded-lg bg-rose-500 text-white text-[10px] font-extrabold flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        ({selectedMemberIds.size})
                      </button>
                    </>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-pink-50 text-pink-600 text-[11px] font-extrabold">
                    {filteredMembers.length}
                  </span>
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!selUnit || !newMemberName.trim()) return;
                  const nextOrder = getNextMemberOrder(activeMembers, selUnit);
                  await createMember(
                    {
                      name: newMemberName.trim(),
                      order: nextOrder,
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

              <div className="space-y-1.5">
                {filteredMembers.map((m) => {
                  const isEditing = editingMemberId === m.id;
                  const checked = selectedMemberIds.has(m.id);
                  return (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white border border-purple-50 text-xs font-bold text-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMemberSelect(m.id)}
                        className="w-3.5 h-3.5 accent-pink-500 cursor-pointer shrink-0"
                      />
                      {isEditing ? (
                        <div className="flex items-center gap-1 flex-1 min-w-0">
                          <input
                            type="number"
                            min={1}
                            value={editingMemberOrder}
                            onChange={(e) => setEditingMemberOrder(e.target.value)}
                            className="w-11 px-1 py-0.5 rounded border border-sky-300 text-[11px] font-extrabold text-center outline-none"
                            title="Order #"
                          />
                          <input
                            value={editingMemberName}
                            onChange={(e) => setEditingMemberName(e.target.value)}
                            autoFocus
                            className="flex-1 min-w-0 px-2 py-0.5 rounded border border-pink-300 text-xs outline-none"
                          />
                        </div>
                      ) : (
                        <span className="flex-1 flex items-start gap-1.5 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-sky-100 border border-sky-300 text-sky-900 text-[10px] font-extrabold shrink-0">
                            {typeof m.order === 'number' && m.order > 0 ? m.order : '—'}
                          </span>
                          <span className="whitespace-normal break-words leading-snug">{m.name}</span>
                        </span>
                      )}
                      <div className="flex items-center gap-0.5 shrink-0">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                if (editingMemberName.trim()) {
                                  const ord = parseInt(editingMemberOrder, 10);
                                  await updateMember(m.id, {
                                    name: editingMemberName.trim(),
                                    ...(Number.isFinite(ord) && ord > 0 ? { order: ord } : {}),
                                  });
                                }
                                setEditingMemberId(null);
                              }}
                              className="p-1 rounded-lg bg-emerald-100 text-emerald-700 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingMemberId(null)}
                              className="p-1 rounded-lg bg-slate-200 border border-slate-400 text-slate-700 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => setShiftTargets([m])}
                              className="p-1 rounded-lg text-slate-600 hover:text-sky-600 cursor-pointer"
                              title="Shift"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMemberId(m.id);
                                setEditingMemberName(m.name);
                                setEditingMemberOrder(
                                  typeof m.order === 'number' && m.order > 0 ? String(m.order) : ''
                                );
                              }}
                              className="p-1 rounded-lg text-slate-600 hover:text-violet-600 cursor-pointer"
                              title="Edit"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                askConfirm(
                                  'Confirm?',
                                  `Move member "${m.name}" to Trash?`,
                                  'Move to Trash',
                                  () => softDeleteMembers([m.id], careUser.uid)
                                )
                              }
                              className="p-1 rounded-lg text-slate-600 hover:text-rose-600 cursor-pointer"
                              title="Move to Trash"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
                {selUnit && filteredMembers.length === 0 && (
                  <p className="text-xs text-slate-400 text-center py-4">No members yet</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: USERS, MEMBER CONFIRMATION & LEADERS */}
      {subTab === 'leaders' && (
        <div className="space-y-3">
          <GlobalInputWindowCard
            globalRule={globalInputRule}
            leaderUsers={allUsers.filter((x) => x.role === 'leader')}
            adminUid={careUser.uid}
          />

          {/* Role Filter & Quick Search Bar */}
          {(() => {
            const pendingCount = allUsers.filter((x) => x.role === 'pending').length;
            const memberCount = allUsers.filter((x) => x.role === 'member').length;
            const staffCount = allUsers.filter(
              (x) => x.role === 'leader' || x.role === 'admin'
            ).length;
            return (
              <div className="care-card rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: `All (${allUsers.length})` },
                      { id: 'pending', label: `Waiting Confirmation (${pendingCount})` },
                      { id: 'member', label: `Confirmed Members (${memberCount})` },
                      { id: 'staff', label: `Leaders & Admins (${staffCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setUserRoleFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold border transition-all cursor-pointer ${
                        userRoleFilter === tab.id
                          ? tab.id === 'pending'
                            ? 'bg-amber-500 text-white border-amber-600 shadow-xs'
                            : tab.id === 'member'
                            ? 'bg-teal-600 text-white border-teal-700 shadow-xs'
                            : 'bg-indigo-950 text-amber-200 border-amber-400 shadow-xs'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-purple-300'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <CuteSelect
                    value={userSortBy}
                    onChange={(v) =>
                      setUserSortBy(
                        v as 'name_asc' | 'name_desc' | 'active_desc' | 'joined_desc' | 'role'
                      )
                    }
                    tone="violet"
                    size="xs"
                    menuTitle="Sort Users"
                    options={[
                      { value: 'name_asc', label: 'Name A → Z' },
                      { value: 'name_desc', label: 'Name Z → A' },
                      { value: 'active_desc', label: 'Last Active' },
                      { value: 'joined_desc', label: 'Newest Joined' },
                      { value: 'role', label: 'Role Order' },
                    ]}
                  />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search user, email or member..."
                    className="sm:w-56 px-3 py-1.5 rounded-xl bg-white border border-purple-200 focus:border-purple-500 outline-none text-xs font-semibold text-indigo-950"
                  />
                </div>
              </div>
            );
          })()}

          {allUsers
            .filter((u) => {
              if (userRoleFilter === 'pending' && u.role !== 'pending') return false;
              if (userRoleFilter === 'member' && u.role !== 'member') return false;
              if (userRoleFilter === 'staff' && u.role !== 'leader' && u.role !== 'admin')
                return false;
              const q = userSearch.trim().toLowerCase();
              if (!q) return true;
              const linkedName =
                (u.linkedMemberId
                  ? activeMembers.find((m) => m.id === u.linkedMemberId)?.name
                  : '') ||
                u.linkedMemberName ||
                '';
              return (
                (u.displayName || '').toLowerCase().includes(q) ||
                (u.email || '').toLowerCase().includes(q) ||
                linkedName.toLowerCase().includes(q)
              );
            })
            .sort((a, b) => {
              const nameOf = (x: CareUser) =>
                ((x.linkedMemberId
                  ? activeMembers.find((m) => m.id === x.linkedMemberId)?.name
                  : '') ||
                  x.linkedMemberName ||
                  x.displayName ||
                  x.email ||
                  '').trim();
              if (userSortBy === 'name_desc') {
                return nameOf(b).localeCompare(nameOf(a), undefined, { sensitivity: 'base' });
              }
              if (userSortBy === 'active_desc') {
                return (b.lastActiveAt || 0) - (a.lastActiveAt || 0);
              }
              if (userSortBy === 'joined_desc') {
                return (b.createdAt || 0) - (a.createdAt || 0);
              }
              if (userSortBy === 'role') {
                const rank: Record<CareUser['role'], number> = {
                  admin: 0,
                  leader: 1,
                  member: 2,
                  pending: 3,
                };
                return (
                  (rank[a.role] ?? 9) - (rank[b.role] ?? 9) ||
                  nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: 'base' })
                );
              }
              return nameOf(a).localeCompare(nameOf(b), undefined, { sensitivity: 'base' });
            })
            .map((u) => {
            const isSelf = u.uid === careUser.uid;
            const isAppointing = appointingUid === u.uid;
            const isExpanded = expandedUserUid === u.uid || isAppointing;
            const isMemberConfirmed = Boolean(u.linkedMemberId);
            const canAppointLeader =
              u.role === 'admin' || u.role === 'leader' || isMemberConfirmed;
            const linkedDisplayName =
              (u.linkedMemberId
                ? activeMembers.find((m) => m.id === u.linkedMemberId)?.name
                : '') ||
              u.linkedMemberName ||
              '';

            return (
              <div
                key={u.uid}
                className={`care-card rounded-2xl transition-all overflow-hidden ${
                  isExpanded ? 'border-amber-400 shadow-md' : 'hover:border-purple-300'
                }`}
              >
                {/* Compact Name Row (Always visible — click to expand dropdown!) */}
                <button
                  type="button"
                  onClick={() => {
                    if (isExpanded && isAppointing) setAppointingUid(null);
                    setExpandedUserUid(isExpanded ? null : u.uid);
                  }}
                  className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left cursor-pointer transition-colors ${
                    isExpanded ? 'bg-gradient-to-r from-indigo-950/5 via-purple-50/70 to-amber-50/60 border-b border-purple-200/80' : 'hover:bg-purple-50/40'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    {u.photoURL ? (
                      <img
                        src={u.photoURL}
                        alt={u.displayName}
                        className="w-8 h-8 rounded-xl object-cover border border-amber-300 shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-900 to-purple-700 border border-amber-400 text-amber-100 text-xs font-extrabold flex items-center justify-center shrink-0">
                        {(linkedDisplayName || u.displayName || 'U').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <span className="text-sm font-extrabold text-indigo-950 truncate">
                          {linkedDisplayName || u.displayName}
                        </span>
                        {linkedDisplayName && linkedDisplayName !== u.displayName && (
                          <span className="text-[10px] font-semibold text-slate-400 truncate hidden sm:inline">
                            ({u.displayName})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase border ${
                        u.role === 'admin'
                          ? 'bg-violet-100 border-violet-400 text-violet-800'
                          : u.role === 'leader'
                          ? 'bg-emerald-100 border-emerald-500 text-emerald-800'
                          : u.role === 'member'
                          ? 'bg-teal-100 border-teal-500 text-teal-900'
                          : 'bg-amber-100 border-amber-400 text-amber-900'
                      }`}
                    >
                      {u.role === 'pending'
                        ? 'Waiting'
                        : u.role === 'member'
                        ? 'Member'
                        : u.role}
                    </span>
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        u.status === 'active' ? 'bg-emerald-500' : 'bg-rose-400'
                      }`}
                      title={u.status === 'active' ? `Active · ${timeAgo(u.lastActiveAt)}` : 'Inactive'}
                    />
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 transition-transform duration-200 ${
                        isExpanded ? 'rotate-180 text-indigo-950' : ''
                      }`}
                    />
                  </div>
                </button>

                {/* Expanded Dropdown Details */}
                {isExpanded && (
                <div className="p-4 sm:p-5 space-y-3.5 animate-pop">
                {/* Row 1: Identity + Primary Actions */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className="text-[11px] font-semibold text-slate-500 truncate">
                      {u.email}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                        u.status === 'active'
                          ? 'bg-sky-50 border-sky-400 text-sky-800'
                          : 'bg-rose-50 border-rose-400 text-rose-700'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      {u.status === 'active' ? `Active · ${timeAgo(u.lastActiveAt)}` : 'Inactive'}
                    </span>
                  </div>

                  {/* Clean Grouped Action Bar */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={!canAppointLeader}
                      title={
                        canAppointLeader
                          ? 'Appoint as Leader'
                          : 'First connect this user to their Member Name below to confirm them before appointing as Leader'
                      }
                      onClick={() => {
                        if (!canAppointLeader) return;
                        setAppointingUid(isAppointing ? null : u.uid);
                        setAssignLevel('unit');
                      }}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 transition-all ${
                        canAppointLeader
                          ? 'care-btn-primary text-white cursor-pointer'
                          : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5 text-amber-300" />
                      {canAppointLeader ? 'Appoint Leader' : 'Confirm Member First'}
                    </button>

                    {!isSelf && (
                      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-300">
                        <button
                          type="button"
                          onClick={() =>
                            updateUserAccess(u.uid, {
                              status: u.status === 'active' ? 'inactive' : 'active',
                            })
                          }
                          className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-white text-slate-700 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                        >
                          {u.status === 'active' ? 'Suspend' : 'Activate'}
                        </button>
                        {u.role === 'leader' && (
                          <button
                            type="button"
                            onClick={() =>
                              askConfirm(
                                'Confirm?',
                                `Remove Leader role from "${u.displayName}"?${
                                  u.linkedMemberId
                                    ? ' They will remain a Confirmed Member with Academy status access.'
                                    : ''
                                }`,
                                'Remove Leader',
                                () =>
                                  updateUserAccess(u.uid, {
                                    role: u.linkedMemberId ? 'member' : 'pending',
                                    assignments: [],
                                    canAddMembers: false,
                                    canSignTeacher: false,
                                    canSignLeader: false,
                                    canSignSJ: false,
                                    canSignOV: false,
                                  })
                              )
                            }
                            className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-amber-50 text-amber-800 hover:bg-amber-100 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <UserMinus className="w-3 h-3" />
                            Unappoint
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            askConfirm(
                              'Confirm?',
                              `Remove "${u.displayName}" (${u.email}) from Care Users?`,
                              'Remove User',
                              () => removeUserAccount(u.uid)
                            )
                          }
                          className="px-2 py-1 rounded-lg text-[11px] font-extrabold bg-rose-50 text-rose-700 hover:bg-rose-100 inline-flex items-center gap-1 cursor-pointer"
                          title="Remove User"
                        >
                          <Trash2 className="w-3 h-3" />
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 2: 3 Neat Equal-Height Control Tiles */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {/* Tile 1: Member Confirmation (Linked Member) */}
                  <div
                    className={`rounded-2xl p-3 space-y-1.5 border ${
                      isMemberConfirmed
                        ? 'bg-teal-50/70 border-teal-400/90'
                        : 'bg-amber-50/70 border-amber-400/90'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-teal-950">
                        Member Confirmation
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase ${
                          isMemberConfirmed
                            ? 'bg-teal-600 text-white'
                            : 'bg-amber-500 text-white'
                        }`}
                      >
                        {isMemberConfirmed ? '✓ Confirmed' : 'Connect Name'}
                      </span>
                    </div>
                    <MemberSearchPicker
                      value={
                        (u.linkedMemberId
                          ? activeMembers.find((m) => m.id === u.linkedMemberId)?.name
                          : '') ||
                        u.linkedMemberName ||
                        ''
                      }
                      members={activeMembers}
                      hierarchy={fullHierarchy}
                      tone="teal"
                      placeholder="Connect to Member Name..."
                      onSelect={async (picked) => {
                        if (picked) {
                          const nextRole =
                            u.role === 'pending' ? 'member' : u.role;
                          await updateUserAccess(u.uid, {
                            linkedMemberId: picked.id,
                            linkedMemberName: picked.name,
                            role: nextRole,
                            status: u.role === 'pending' ? 'active' : u.status,
                          });
                        } else {
                          await updateUserAccess(u.uid, {
                            linkedMemberId: '',
                            linkedMemberName: '',
                            ...(u.role === 'member' ? { role: 'pending' } : {}),
                          });
                        }
                      }}
                    />
                    {u.role === 'pending' && (
                      <p className="text-[10px] font-semibold text-amber-900/90 leading-snug">
                        Connecting a name confirms this member &amp; opens their Elohim &amp; Preaching Academy status.
                      </p>
                    )}
                    {u.role === 'member' && (
                      <p className="text-[10px] font-semibold text-teal-900/90 leading-snug">
                        Member can view only their Elohim &amp; Preaching Academy status. Click <strong>Appoint Leader</strong> above to promote.
                      </p>
                    )}
                  </div>

                  {/* Tile 2: Input Access */}
                  <div className="rounded-2xl bg-violet-50/60 border border-violet-300/80 p-3">
                    {u.role === 'admin' ? (
                      <div className="space-y-1.5">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-violet-900 block">
                          Input Access
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-100 border border-violet-300 text-[11px] font-extrabold text-violet-900">
                          Full Access (All Dates)
                        </span>
                      </div>
                    ) : u.role === 'leader' ? (
                      <LeaderInputWindowRow user={u} globalRule={globalInputRule} />
                    ) : (
                      <div className="space-y-1.5">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-violet-900 block">
                          Input Access
                        </span>
                        <p className="text-[11px] font-semibold text-slate-500">
                          Read-only member view. Available after appointing as Leader.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Tile 3: Permissions */}
                  <div className="rounded-2xl bg-amber-50/55 border border-amber-300/80 p-3 space-y-1.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-900 block">
                      Leader Permissions
                    </span>
                    {u.role === 'admin' || u.role === 'leader' ? (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={u.role === 'admin'}
                        onClick={() =>
                          updateUserAccess(u.uid, { canAddMembers: !u.canAddMembers })
                        }
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition-all cursor-pointer disabled:opacity-70 ${
                          u.canAddMembers || u.role === 'admin'
                            ? 'bg-emerald-100 border-emerald-500 text-emerald-900'
                            : 'bg-white border-slate-300 text-slate-600 hover:border-emerald-400'
                        }`}
                      >
                        {u.canAddMembers || u.role === 'admin'
                          ? '✓ Add Members'
                          : '+ Add Members'}
                      </button>

                      <button
                        type="button"
                        disabled={u.role === 'admin'}
                        onClick={async () => {
                          const next = !u.canSignTeacher;
                          await updateUserAccess(u.uid, { canSignTeacher: next });
                          if (u.linkedMemberId && careUser) {
                            await syncMemberInAcademyRoster(
                              'teacherMemberIds',
                              u.linkedMemberId,
                              next,
                              careUser
                            );
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition-all cursor-pointer disabled:opacity-70 ${
                          u.canSignTeacher || u.role === 'admin'
                            ? 'bg-cyan-200/80 border-cyan-500 text-cyan-950'
                            : 'bg-white border-slate-300 text-slate-600 hover:border-cyan-400'
                        }`}
                        title="Appoint as Academy Teacher (syncs Members-list name to Elohim & Preaching Academy)"
                      >
                        {u.canSignTeacher || u.role === 'admin'
                          ? '✓ Teacher'
                          : '+ Appoint Teacher'}
                      </button>

                      <button
                        type="button"
                        disabled={u.role === 'admin'}
                        onClick={async () => {
                          const next = !u.canSignLeader;
                          await updateUserAccess(u.uid, { canSignLeader: next });
                          if (u.linkedMemberId && careUser) {
                            await syncMemberInAcademyRoster(
                              'leaderMemberIds',
                              u.linkedMemberId,
                              next,
                              careUser
                            );
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition-all cursor-pointer disabled:opacity-70 ${
                          u.canSignLeader || u.role === 'admin'
                            ? 'bg-indigo-200/80 border-indigo-500 text-indigo-950'
                            : 'bg-white border-slate-300 text-slate-600 hover:border-indigo-400'
                        }`}
                        title="Appoint as Academy Leader (syncs Members-list name to Elohim & Preaching Academy)"
                      >
                        {u.canSignLeader || u.role === 'admin'
                          ? '✓ Leader'
                          : '+ Appoint Leader'}
                      </button>

                      <button
                        type="button"
                        disabled={u.role === 'admin'}
                        onClick={async () => {
                          const next = !u.canSignSJ;
                          await updateUserAccess(u.uid, { canSignSJ: next });
                          if (u.linkedMemberId && careUser) {
                            await syncMemberInAcademyRoster(
                              'sjMemberIds',
                              u.linkedMemberId,
                              next,
                              careUser
                            );
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition-all cursor-pointer disabled:opacity-70 ${
                          u.canSignSJ || u.role === 'admin'
                            ? 'bg-amber-200/80 border-amber-500 text-amber-950'
                            : 'bg-white border-slate-300 text-slate-600 hover:border-amber-400'
                        }`}
                        title="Allow this user to confirm Saengdonim / Jibsanim stamps in Academies"
                      >
                        {u.canSignSJ || u.role === 'admin'
                          ? '✓ Saengdo / Jibsanim'
                          : '+ Appoint S/J'}
                      </button>

                      <button
                        type="button"
                        disabled={u.role === 'admin'}
                        onClick={async () => {
                          const next = !u.canSignOV;
                          await updateUserAccess(u.uid, { canSignOV: next });
                          if (u.linkedMemberId && careUser) {
                            await syncMemberInAcademyRoster(
                              'ovMemberIds',
                              u.linkedMemberId,
                              next,
                              careUser
                            );
                          }
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition-all cursor-pointer disabled:opacity-70 ${
                          u.canSignOV || u.role === 'admin'
                            ? 'bg-emerald-200/80 border-emerald-500 text-emerald-950'
                            : 'bg-white border-slate-300 text-slate-600 hover:border-emerald-400'
                        }`}
                        title="Appoint as Academy Overseer (syncs Members-list name to Elohim & Preaching Academy)"
                      >
                        {u.canSignOV || u.role === 'admin'
                          ? '✓ Overseer'
                          : '+ Appoint OV'}
                      </button>
                      {u.role !== 'admin' && (() => {
                        const grantedCnt = (u.lifeNumberViewMemberIds || []).length;
                        return (
                          <button
                            type="button"
                            onClick={() => setLifeAccessTarget(u)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition-all cursor-pointer ${
                              grantedCnt > 0
                                ? 'bg-teal-100 border-teal-500 text-teal-950'
                                : 'bg-white border-slate-300 text-slate-600 hover:border-teal-400'
                            }`}
                            title="Choose specific members (within appointed Group/Unit) whose full Life Number this leader may view"
                          >
                            {grantedCnt > 0
                              ? `✓ Life No View (${grantedCnt})`
                              : 'Life No: Masked'}
                          </button>
                        );
                      })()}
                    </div>
                    ) : (
                      <p className="text-[11px] font-semibold text-slate-500">
                        Available after appointing as Leader.
                      </p>
                    )}
                  </div>
                </div>

                {/* Row 3: Assigned Scopes */}
                {u.assignments?.length > 0 && (
                  <div className="rounded-2xl bg-purple-50/50 border border-purple-200/80 px-3 py-2 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-purple-900 shrink-0 mr-1">
                      Assigned Scopes ({u.assignments.length}):
                    </span>
                    {u.assignments.map((a, i) => {
                      const matchCount = activeMembers.filter((m) =>
                        a.level === 'project'
                          ? m.projectId === a.nodeId
                          : a.level === 'area'
                          ? m.areaId === a.nodeId
                          : a.level === 'age'
                          ? m.ageId === a.nodeId
                          : a.level === 'group'
                          ? m.groupId === a.nodeId
                          : m.unitId === a.nodeId
                      ).length;
                      return (
                        <span
                          key={`${a.level}-${a.nodeId}-${i}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-purple-200 text-xs font-bold text-indigo-950 shadow-2xs"
                        >
                          <Building2 className="w-3 h-3 text-pink-600" />
                          <span className="uppercase text-[10px] font-extrabold text-pink-700">
                            {LEVEL_LABELS[a.level].singular}:
                          </span>
                          {a.nodeName}
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold border tabular-nums ${
                              matchCount > 0
                                ? 'bg-emerald-100 border-emerald-400 text-emerald-800'
                                : 'bg-amber-100 border-amber-400 text-amber-900'
                            }`}
                            title={`${matchCount} active member(s) in this assigned scope`}
                          >
                            {matchCount}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveAssignment(u, i)}
                            className="ml-0.5 p-0.5 rounded-full hover:bg-rose-100 text-rose-500 cursor-pointer"
                            title="Remove assignment"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                {isAppointing && (
                  <div className="p-3.5 sm:p-4 rounded-2xl bg-purple-50/80 border-2 border-amber-400/70 space-y-3 animate-pop">
                    {/* Step 1: Role / Level tap pills */}
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-extrabold text-violet-900 uppercase tracking-wide">
                        1. Select Leader Role
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {(
                          [
                            { id: 'project', label: 'Main Zion', cls: 'from-pink-600 to-rose-500' },
                            { id: 'area', label: 'Zion', cls: 'from-violet-600 to-purple-500' },
                            { id: 'age', label: 'Age', cls: 'from-sky-600 to-blue-500' },
                            { id: 'group', label: 'Group', cls: 'from-amber-600 to-orange-500' },
                            { id: 'unit', label: 'Unit', cls: 'from-emerald-600 to-teal-500' },
                          ] as { id: HierarchyLevel; label: string; cls: string }[]
                        ).map((lvl) => {
                          const active = assignLevel === lvl.id;
                          return (
                            <button
                              key={lvl.id}
                              type="button"
                              onClick={() => setAssignLevel(lvl.id)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition-all ${
                                active
                                  ? `bg-gradient-to-r ${lvl.cls} text-white border-transparent shadow-sm scale-[1.03]`
                                  : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                              }`}
                            >
                              {lvl.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Step 2: Fast Cascading Pickers (zero 3,000-item lists!) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-extrabold text-pink-700 uppercase">
                          Main Zion
                        </label>
                        <CuteSelect
                          value={effAssignProjId}
                          tone="pink"
                          menuTitle="Main Zion"
                          className="mt-1 w-full py-2"
                          onChange={(v) => {
                            setAssignProjId(v);
                            setAssignAreaId('');
                            setAssignAgeId('');
                            setAssignGroupId('');
                            setAssignUnitId('');
                          }}
                          options={activeProjects.map((p) => ({ value: p.id, label: p.name }))}
                        />
                      </div>

                      {assignLevel !== 'project' && (
                        <div>
                          <label className="text-[10px] font-extrabold text-violet-700 uppercase">
                            Zion
                          </label>
                          <CuteSelect
                            value={effAssignAreaId}
                            tone="violet"
                            menuTitle="Zion"
                            className="mt-1 w-full py-2"
                            disabled={assignAreaOpts.length === 0}
                            placeholder="No Zions"
                            onChange={(v) => {
                              setAssignAreaId(v);
                              setAssignAgeId('');
                              setAssignGroupId('');
                              setAssignUnitId('');
                            }}
                            options={assignAreaOpts.map((a) => ({ value: a.id, label: a.name }))}
                          />
                        </div>
                      )}
                    </div>

                    {/* Step 3: One-tap Age Pills */}
                    {(assignLevel === 'age' || assignLevel === 'group' || assignLevel === 'unit') && (
                      <div className="space-y-1">
                        <p className="text-[10px] font-extrabold text-sky-700 uppercase">Age</p>
                        <div className="flex flex-wrap gap-1.5">
                          {assignAgeOpts.map((ag) => {
                            const active = effAssignAgeId === ag.id;
                            return (
                              <button
                                key={ag.id}
                                type="button"
                                onClick={() => {
                                  setAssignAgeId(ag.id);
                                  setAssignGroupId('');
                                  setAssignUnitId('');
                                }}
                                title={ag.name}
                                className={`min-w-[44px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition-all ${
                                  active
                                    ? 'bg-sky-600 text-white border-sky-700 shadow-sm'
                                    : 'bg-white border-sky-300 text-sky-900 hover:bg-sky-50'
                                }`}
                              >
                                {getAgeShortCode(ag)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Step 4: One-tap Group Pills */}
                    {(assignLevel === 'group' || assignLevel === 'unit') && (
                      <div className="space-y-1">
                        <p className="text-[10px] font-extrabold text-amber-800 uppercase">Group</p>
                        <div className="flex flex-wrap gap-1.5">
                          {assignGroupOpts.map((g) => {
                            const active = effAssignGroupId === g.id;
                            const info = getNumberAndCustomName(g, 'group');
                            return (
                              <button
                                key={g.id}
                                type="button"
                                onClick={() => {
                                  setAssignGroupId(g.id);
                                  setAssignUnitId('');
                                }}
                                title={g.name}
                                className={`min-w-[40px] px-2.5 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition-all ${
                                  active
                                    ? 'bg-amber-500 text-white border-amber-700 shadow-sm'
                                    : 'bg-white border-amber-400 text-amber-900 hover:bg-amber-50'
                                }`}
                              >
                                {info.compactLabel}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Step 5: One-tap Unit Pills */}
                    {assignLevel === 'unit' && (
                      <div className="space-y-1">
                        <p className="text-[10px] font-extrabold text-emerald-800 uppercase">Unit</p>
                        <div className="flex flex-wrap gap-1.5">
                          {assignUnitOpts.map((un) => {
                            const active = effAssignUnitId === un.id;
                            const info = getNumberAndCustomName(un, 'unit');
                            return (
                              <button
                                key={un.id}
                                type="button"
                                onClick={() => setAssignUnitId(un.id)}
                                title={un.name}
                                className={`min-w-[46px] px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition-all ${
                                  active
                                    ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm'
                                    : 'bg-white border-emerald-400 text-emerald-900 hover:bg-emerald-50'
                                }`}
                              >
                                {info.compactLabel}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Live Preview + Phone-friendly Save / Cancel Buttons */}
                    <div className="pt-2 border-t border-amber-300/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="text-xs font-extrabold text-indigo-950 truncate">
                        <span className="text-[10px] uppercase text-pink-600 mr-1.5">
                          {LEVEL_LABELS[assignLevel].singular} Leader:
                        </span>
                        {resolvedAssignment?.nodeName || 'Select scope'}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setAppointingUid(null)}
                          className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-extrabold cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={!resolvedAssignment || assignSaving}
                          onClick={() => handleAddAssignment(u)}
                          className="flex-1 sm:flex-initial care-btn-primary px-4 py-2 rounded-xl text-xs font-extrabold text-white flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {assignSaving ? 'Saving...' : 'Save Appointment'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* SUB-TAB 3: TRASH (Restore or Permanent Delete) */}
      {subTab === 'trash' && (
        <div className="care-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-extrabold text-slate-800 flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-rose-500" />
                Trash Bin
              </h3>
              <p className="text-xs text-slate-500">
                Restore deleted items back anytime or permanently delete them.
              </p>
            </div>
            {trashedItems.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  askConfirm(
                    'Empty Trash?',
                    `Permanently delete all ${trashedItems.length} item(s) in Trash? This cannot be undone.`,
                    'Permanent Delete All',
                    async () => {
                      for (const item of trashedItems) {
                        await permanentDeleteFromTrash(item.level, item.id);
                      }
                    }
                  )
                }
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
              >
                Empty Trash
              </button>
            )}
          </div>

          {trashedItems.length === 0 ? (
            <div className="py-10 text-center text-slate-400 text-xs font-bold">
              Trash is empty! 🎉
            </div>
          ) : (
            <div className="divide-y divide-purple-50 rounded-2xl bg-white border border-purple-100 overflow-hidden">
              {trashedItems.map((item) => (
                <div
                  key={`${item.level}-${item.id}`}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-rose-50/30"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold uppercase shrink-0 ${item.badgeCls}`}
                    >
                      {item.typeLabel}
                    </span>
                    <span className="text-sm font-extrabold text-slate-800 truncate">
                      {item.name}
                    </span>
                    {item.deletedAt && (
                      <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                        {timeAgo(item.deletedAt)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => restoreFromTrash(item.level, item.id)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        askConfirm(
                          'Permanent Delete?',
                          `Permanently delete ${item.typeLabel} "${item.name}"? This cannot be undone.`,
                          'Delete Forever',
                          () => permanentDeleteFromTrash(item.level, item.id)
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-extrabold flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete Forever
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3b: PENDING POSITION RECOMMENDATION REQUESTS */}
      {subTab === 'requests' && (
        <div className="space-y-3">
          {pendingRecs.length === 0 ? (
            <div className="care-card rounded-3xl p-8 text-center">
              <p className="text-sm font-extrabold text-indigo-950">No pending position recommendations</p>
              <p className="text-xs font-semibold text-slate-500 mt-1">
                When leaders submit from Cultivate → Personal Recommendation, they appear here instantly.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {pendingRecs.map((rec) => (
                <div key={rec.id} className="care-card rounded-3xl p-4 space-y-2.5 border-l-4 border-l-amber-500">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-black text-indigo-950">{rec.memberName}</p>
                      <p className="text-[11px] font-bold text-slate-600">
                        {rec.currentPosition || 'No position'} →{' '}
                        <span className="text-violet-800 font-extrabold">{rec.appliedPosition}</span>
                        {rec.appliedTitle ? ` · ${rec.appliedTitle}` : ''}
                      </p>
                      <p className="text-[10px] font-bold text-slate-500 mt-0.5">
                        Recommended by {rec.recommendedByName}
                        {rec.targetAreaName ? ` · Target: ${rec.targetAreaName}` : ''}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-500 text-amber-900 text-[10px] font-extrabold">
                      Pending
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 font-medium line-clamp-2">{rec.reason}</p>
                  <button
                    type="button"
                    onClick={() => setReviewingRec(rec)}
                    className="w-full care-btn-primary py-2 rounded-xl text-xs font-extrabold cursor-pointer"
                  >
                    Review · Approve &amp; Apply Position
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 4: GOOGLE DRIVE STORAGE (Care (App) under admin11008@gmail.com) */}
      {subTab === 'drive' && <DriveSettingsPanel uid={careUser.uid} />}

      <RecommendationReviewModal
        rec={reviewingRec}
        careUser={careUser}
        isAdmin={true}
        onClose={() => setReviewingRec(null)}
      />

      {/* Shift Members Modal */}
      <ShiftMembersModal
        open={shiftTargets.length > 0}
        memberNames={shiftTargets.map((m) => m.name)}
        hierarchy={fullHierarchy}
        onConfirm={async (targetUnit: UnitNode) => {
          const ids = shiftTargets.map((m) => m.id);
          await shiftMembersToUnit(ids, targetUnit, activeMembers);
          setShiftTargets([]);
          setSelectedMemberIds((prev) => {
            const next = new Set(prev);
            ids.forEach((id) => next.delete(id));
            return next;
          });
        }}
        onCancel={() => setShiftTargets([])}
      />

      {/* Reusable Confirm? Dialog */}
      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />
      {lifeAccessTarget && (
        <LifeNumberAccessModal
          open={true}
          targetUser={lifeAccessTarget}
          fullHierarchy={fullHierarchy}
          onClose={() => setLifeAccessTarget(null)}
        />
      )}
    </div>
  );
};

interface HierarchyColumnProps {
  title: string;
  subtitle: string;
  accent: string;
  items: { id: string; name: string; code?: string; orderIndex?: number }[];
  codeKind?: 'age' | 'group' | 'unit';
  selectedId: string;
  onSelect: (id: string) => void;
  inputValue: string;
  onInputChange: (v: string) => void;
  placeholder: string;
  canAdd: boolean;
  onAdd: () => Promise<void>;
  onRename: (
    id: string,
    nextName: string,
    identity?: { code?: string; orderIndex?: number }
  ) => Promise<void>;
  onDelete: (item: { id: string; name: string }) => void;
}

const HierarchyColumn: React.FC<HierarchyColumnProps> = ({
  title,
  subtitle,
  accent,
  items,
  codeKind,
  selectedId,
  onSelect,
  inputValue,
  onInputChange,
  placeholder,
  canAdd,
  onAdd,
  onRename,
  onDelete,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editVal, setEditVal] = useState('');
  const [editNum, setEditNum] = useState('');
  const [adding, setAdding] = useState(false);

  const findFirstMissingSlot = (excludeId: string): number => {
    const used = new Set<number>();
    items.forEach((it) => {
      if (it.id === excludeId) return;
      const idx =
        codeKind === 'group'
          ? getGroupOrderIndex(it)
          : codeKind === 'unit'
          ? getUnitOrderIndex(it)
          : 999;
      if (idx > 0 && idx < 900) used.add(idx);
    });
    let n = 1;
    while (used.has(n)) n += 1;
    return n;
  };

  const commitEdit = async (item: { id: string; name: string; code?: string; orderIndex?: number }) => {
    const trimmed = editVal.trim();
    if (codeKind === 'group' || codeKind === 'unit') {
      const parsedNum = parseInt(editNum, 10);
      const fallbackNum = parseInt(getNumberAndCustomName(item, codeKind).num, 10);
      const finalNum =
        Number.isFinite(parsedNum) && parsedNum > 0
          ? parsedNum
          : Number.isFinite(fallbackNum) && fallbackNum > 0
          ? fallbackNum
          : findFirstMissingSlot(item.id);
      const prefix = codeKind === 'group' ? 'G' : 'U';
      const defaultName = `${codeKind === 'group' ? 'Group' : 'Unit'} ${finalNum}`;
      await onRename(item.id, trimmed || defaultName, {
        code: `${prefix}${finalNum}`,
        orderIndex: finalNum,
      });
    } else if (trimmed) {
      await onRename(item.id, trimmed);
    }
    setEditingId(null);
  };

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
          if (adding) return;
          setAdding(true);
          try {
            await onAdd();
          } finally {
            setAdding(false);
          }
        }}
        className="flex gap-1.5 mb-3"
      >
        <input
          type="text"
          disabled={!canAdd || adding}
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          placeholder={adding ? 'Creating defaults...' : placeholder}
          className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border border-purple-100 text-xs font-semibold outline-none focus:border-pink-400 disabled:bg-slate-50"
        />
        <button
          type="submit"
          disabled={!canAdd || !inputValue.trim() || adding}
          className={`px-3 py-2 rounded-xl bg-gradient-to-r ${accent} text-white text-xs font-bold disabled:opacity-40 cursor-pointer`}
        >
          {adding ? '...' : <Plus className="w-4 h-4" />}
        </button>
      </form>

      <div className="space-y-1.5">
        {items.map((item) => {
          const active = item.id === selectedId;
          const isEditing = editingId === item.id;
          return (
            <div
              key={item.id}
              onClick={() => !isEditing && onSelect(item.id)}
              className={`flex items-center justify-between gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                active
                  ? `bg-gradient-to-r ${accent} text-white shadow-sm`
                  : 'bg-white border border-purple-50 text-slate-700 hover:border-pink-200'
              }`}
            >
              {isEditing ? (
                <div className="flex items-center gap-1.5 flex-1 min-w-0" onClick={(e) => e.stopPropagation()}>
                  {codeKind === 'group' || codeKind === 'unit' ? (
                    <input
                      type="number"
                      min={1}
                      value={editNum}
                      onChange={(e) => setEditNum(e.target.value)}
                      onKeyDown={async (e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          await commitEdit(item);
                        } else if (e.key === 'Escape') {
                          setEditingId(null);
                        }
                      }}
                      placeholder="No"
                      title="Fixed number (e.g. 1)"
                      className="w-11 px-1 py-0.5 rounded bg-white text-slate-900 border border-amber-400 text-center text-xs font-extrabold outline-none shrink-0"
                    />
                  ) : codeKind === 'age' ? (
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold shrink-0 ${
                        active
                          ? 'bg-black/25 border border-white/45 text-white'
                          : 'bg-sky-50 border border-sky-300 text-sky-900'
                      }`}
                    >
                      {getAgeShortCode(item)}
                    </span>
                  ) : null}
                  <input
                    value={editVal}
                    onChange={(e) => setEditVal(e.target.value)}
                    onKeyDown={async (e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        await commitEdit(item);
                      } else if (e.key === 'Escape') {
                        setEditingId(null);
                      }
                    }}
                    placeholder={
                      codeKind === 'group'
                        ? 'Name (e.g. Paul)'
                        : codeKind === 'unit'
                        ? 'Name (e.g. Raju)'
                        : 'Name'
                    }
                    autoFocus
                    className="flex-1 min-w-0 px-2 py-0.5 rounded bg-white text-slate-800 border border-pink-300 text-xs outline-none"
                  />
                </div>
              ) : (
                <span
                  className="truncate flex-1 flex items-center gap-1.5"
                  title={item.name}
                >
                  {codeKind ? (() => {
                    const rawCode =
                      codeKind === 'age'
                        ? getAgeShortCode(item)
                        : codeKind === 'group'
                        ? getGroupShortCode(item)
                        : getUnitShortCode(item);
                    const displayCode = codeKind === 'age' ? rawCode : stripPrefixNum(rawCode);
                    const badgeColor = active
                      ? 'bg-black/25 border border-white/45 text-white'
                      : codeKind === 'age'
                      ? 'bg-sky-50 border border-sky-300 text-sky-900'
                      : codeKind === 'group'
                      ? 'bg-amber-50 border border-amber-400 text-amber-900'
                      : 'bg-emerald-50 border border-emerald-400 text-emerald-900';

                    const customLabel =
                      codeKind === 'age'
                        ? CANONICAL_AGES.some(
                            (d) =>
                              d.code === rawCode &&
                              d.name.toLowerCase() === item.name.trim().toLowerCase()
                          )
                          ? ''
                          : item.name
                        : getNumberAndCustomName(item, codeKind).customName;

                    return (
                      <>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold shrink-0 ${badgeColor}`}
                          title={`${item.name} (Fixed ID: ${rawCode})`}
                        >
                          {displayCode}
                        </span>
                        {customLabel && (
                          <span className="truncate font-extrabold">{customLabel}</span>
                        )}
                      </>
                    );
                  })() : (
                    <span className="truncate">{item.name}</span>
                  )}
                </span>
              )}

              <div className="flex items-center gap-0.5 shrink-0">
                {isEditing ? (
                  <>
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
                        await commitEdit(item);
                      }}
                      className="p-1 rounded-lg bg-emerald-500 text-white cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(null);
                      }}
                      className="p-1 rounded-lg bg-slate-200 text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingId(item.id);
                        if (codeKind === 'group' || codeKind === 'unit') {
                          const info = getNumberAndCustomName(item, codeKind);
                          setEditVal(info.customName);
                          const existingIdx = parseInt(info.num, 10);
                          setEditNum(
                            Number.isFinite(existingIdx) && existingIdx > 0
                              ? String(existingIdx)
                              : String(findFirstMissingSlot(item.id))
                          );
                        } else {
                          setEditVal(item.name);
                          setEditNum('');
                        }
                      }}
                      className={`p-1 rounded-lg transition-colors cursor-pointer ${
                        active
                          ? 'hover:bg-white/20 text-white'
                          : 'text-slate-600 hover:text-violet-700'
                      }`}
                      title={
                        codeKind === 'group' || codeKind === 'unit'
                          ? 'Add / Edit name (number stays fixed)'
                          : 'Edit'
                      }
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(item);
                      }}
                      className={`p-1 rounded-lg transition-colors cursor-pointer ${
                        active
                          ? 'hover:bg-white/20 text-white'
                          : 'text-slate-600 hover:text-rose-600'
                      }`}
                      title="Move to Trash"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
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
