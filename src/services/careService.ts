import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  writeBatch,
  addDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type {
  AcademyRoleRoster,
  AcademySlotData,
  AcademySlotKey,
  AttendanceSlot,
  CareUser,
  HierarchyLevel,
  InputWindowRule,
  LeaderAssignment,
  Member,
  MemberPhoto,
  VisitLogItem,
  VisitWeekEntry,
} from '../types/care';
import { emitHierarchyRefresh } from '../utils/fastCache';
import { buildVisitWeekEntry } from '../utils/visits';

const lastActiveTouchByUid = new Map<string, number>();

function touchLastActive(uid: string): void {
  const now = Date.now();
  const prev = lastActiveTouchByUid.get(uid) || 0;
  if (now - prev < 5 * 60 * 1000) return;
  lastActiveTouchByUid.set(uid, now);
  updateDoc(doc(db, 'users', uid), { lastActiveAt: now }).catch(() => {});
}

export async function ensureUserProfile(firebaseUser: {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}): Promise<CareUser> {
  const userRef = doc(db, 'users', firebaseUser.uid);
  const snap = await getDoc(userRef);
  const now = Date.now();

  if (snap.exists()) {
    const existing = snap.data() as CareUser;
    const nextName = firebaseUser.displayName || existing.displayName || 'Care Member';
    const nextPhoto = firebaseUser.photoURL || existing.photoURL || '';
    const stale = !existing.lastActiveAt || now - existing.lastActiveAt > 5 * 60 * 1000;
    const changed = nextName !== existing.displayName || nextPhoto !== existing.photoURL;
    if (stale || changed) {
      await updateDoc(userRef, {
        lastActiveAt: now,
        displayName: nextName,
        photoURL: nextPhoto,
      });
      return { ...existing, displayName: nextName, photoURL: nextPhoto, lastActiveAt: now };
    }
    return existing;
  }

  // Check if app already has an initialized admin
  const configRef = doc(db, 'config', 'app');
  const configSnap = await getDoc(configRef);
  const isFirstAdmin = !configSnap.exists();

  const newUser: CareUser = {
    uid: firebaseUser.uid,
    email: firebaseUser.email || '',
    displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Care Member',
    photoURL: firebaseUser.photoURL || '',
    role: isFirstAdmin ? 'admin' : 'pending',
    canAddMembers: isFirstAdmin,
    assignments: [],
    status: 'active',
    lastActiveAt: now,
    createdAt: now,
  };

  await setDoc(userRef, newUser);

  if (isFirstAdmin) {
    await setDoc(configRef, {
      adminInitialized: true,
      ownerUid: firebaseUser.uid,
      ownerEmail: firebaseUser.email || '',
      createdAt: now,
    });
  }

  return newUser;
}

import { CANONICAL_AGES, getNextMemberOrder } from '../utils/ordering';

export const DEFAULT_AGE_CATEGORIES = CANONICAL_AGES.map((a) => a.name);

export const DEFAULT_GROUPS_PER_AGE = 10;
export const DEFAULT_UNITS_PER_GROUP = 3;

function collectionForLevel(level: HierarchyLevel | 'member'): string {
  if (level === 'project') return 'projects';
  if (level === 'area') return 'areas';
  if (level === 'age') return 'ages';
  if (level === 'group') return 'groups';
  if (level === 'unit') return 'units';
  return 'members';
}

async function commitSetOps(
  ops: { ref: ReturnType<typeof doc>; data: Record<string, unknown> }[]
): Promise<void> {
  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    ops.slice(i, i + 400).forEach((op) => batch.set(op.ref, op.data));
    await batch.commit();
  }
}

export async function createHierarchyNode(
  level: HierarchyLevel,
  payload: Record<string, unknown>,
  uid: string
): Promise<string> {
  const colName = collectionForLevel(level);
  const now = Date.now();
  const docRef = await addDoc(collection(db, colName), {
    ...payload,
    deleted: false,
    createdAt: now,
    createdBy: uid,
  });

  const ops: { ref: ReturnType<typeof doc>; data: Record<string, unknown> }[] = [];

  const enqueueDefaultUnitsForGroup = (
    projectId: string,
    areaId: string,
    ageId: string,
    groupId: string
  ) => {
    for (let u = 1; u <= DEFAULT_UNITS_PER_GROUP; u++) {
      ops.push({
        ref: doc(collection(db, 'units')),
        data: {
          name: `Unit ${u}`,
          code: `U${u}`,
          orderIndex: u,
          projectId,
          areaId,
          ageId,
          groupId,
          deleted: false,
          createdAt: now,
          createdBy: uid,
        },
      });
    }
  };

  const enqueueDefaultGroupsForAge = (projectId: string, areaId: string, ageId: string) => {
    for (let g = 1; g <= DEFAULT_GROUPS_PER_AGE; g++) {
      const grpRef = doc(collection(db, 'groups'));
      ops.push({
        ref: grpRef,
        data: {
          name: `Group ${g}`,
          code: `G${g}`,
          orderIndex: g,
          projectId,
          areaId,
          ageId,
          deleted: false,
          createdAt: now,
          createdBy: uid,
        },
      });
      enqueueDefaultUnitsForGroup(projectId, areaId, ageId, grpRef.id);
    }
  };

  // 1. Area created -> 10 default Ages -> each with 10 default Groups -> each with 3 default Units
  if (level === 'area' && typeof payload.projectId === 'string') {
    const projectId = payload.projectId;
    CANONICAL_AGES.forEach((ageDef) => {
      const ageRef = doc(collection(db, 'ages'));
      ops.push({
        ref: ageRef,
        data: {
          name: ageDef.name,
          code: ageDef.code,
          orderIndex: ageDef.orderIndex,
          projectId,
          areaId: docRef.id,
          deleted: false,
          createdAt: now,
          createdBy: uid,
        },
      });
      enqueueDefaultGroupsForAge(projectId, docRef.id, ageRef.id);
    });
  }

  // 2. Age created -> 10 default Groups -> each with 3 default Units
  if (
    level === 'age' &&
    typeof payload.projectId === 'string' &&
    typeof payload.areaId === 'string'
  ) {
    enqueueDefaultGroupsForAge(payload.projectId, payload.areaId, docRef.id);
  }

  // 3. Group created -> 3 default Units
  if (
    level === 'group' &&
    typeof payload.projectId === 'string' &&
    typeof payload.areaId === 'string' &&
    typeof payload.ageId === 'string'
  ) {
    enqueueDefaultUnitsForGroup(payload.projectId, payload.areaId, payload.ageId, docRef.id);
  }

  if (ops.length > 0) {
    await commitSetOps(ops);
  }

  emitHierarchyRefresh();
  return docRef.id;
}

export async function renameHierarchyNode(
  level: HierarchyLevel,
  id: string,
  name: string,
  identity?: { code?: string; orderIndex?: number }
): Promise<void> {
  const patch: Record<string, unknown> = { name: name.trim() };
  if (identity?.code !== undefined) patch.code = identity.code;
  if (typeof identity?.orderIndex === 'number' && identity.orderIndex > 0) {
    patch.orderIndex = identity.orderIndex;
  }
  await updateDoc(doc(db, collectionForLevel(level), id), patch);
  if (level === 'group' || level === 'unit') {
    emitHierarchyRefresh();
  }
}

/**
 * Soft-deletes a hierarchy node into Trash.
 * IMPORTANT: NEVER deletes Members — members are always preserved!
 */
export async function softDeleteHierarchyNode(
  level: HierarchyLevel,
  id: string,
  uid: string
): Promise<void> {
  const colName = collectionForLevel(level);
  await updateDoc(doc(db, colName, id), {
    deleted: true,
    deletedAt: Date.now(),
    deletedBy: uid,
  });
  if (level === 'group' || level === 'unit') {
    emitHierarchyRefresh();
  }
}

export async function restoreFromTrash(
  level: HierarchyLevel | 'member',
  id: string
): Promise<void> {
  await updateDoc(doc(db, collectionForLevel(level), id), {
    deleted: false,
  });
  if (level === 'group' || level === 'unit') {
    emitHierarchyRefresh();
  }
}

export async function permanentDeleteFromTrash(
  level: HierarchyLevel | 'member',
  id: string
): Promise<void> {
  await deleteDoc(doc(db, collectionForLevel(level), id));
  if (level === 'group' || level === 'unit') {
    emitHierarchyRefresh();
  }
}

export async function softDeleteMembers(ids: string[], uid: string): Promise<void> {
  const now = Date.now();
  for (let i = 0; i < ids.length; i += 450) {
    const batch = writeBatch(db);
    ids.slice(i, i + 450).forEach((id) => {
      batch.update(doc(db, 'members', id), {
        deleted: true,
        deletedAt: now,
        deletedBy: uid,
      });
    });
    await batch.commit();
  }
}

export async function createMember(
  data: Omit<Member, 'id' | 'createdAt' | 'createdBy'>,
  uid: string
): Promise<string> {
  const docRef = await addDoc(collection(db, 'members'), {
    ...data,
    active: true,
    deleted: false,
    createdAt: Date.now(),
    createdBy: uid,
  });
  return docRef.id;
}

export async function updateMember(id: string, data: Partial<Member>): Promise<void> {
  await updateDoc(doc(db, 'members', id), data);
}

export type MemberLocationField = 'location' | 'location2' | 'location3';

export async function updateMemberLocation(
  id: string,
  location: Member['location'] | null,
  field: MemberLocationField = 'location'
): Promise<void> {
  if (!location) {
    await updateDoc(doc(db, 'members', id), { [field]: deleteField() });
  } else {
    const clean: Record<string, unknown> = {
      lat: Number(location.lat),
      lng: Number(location.lng),
    };
    if (location.label && location.label.trim()) {
      clean.label = location.label.trim().slice(0, 200);
    }
    await updateDoc(doc(db, 'members', id), { [field]: clean });
  }
}

export async function updateMemberLifeNumber(id: string, lifeNumber: string): Promise<void> {
  const clean = lifeNumber.trim().slice(0, 64);
  if (!clean) {
    await updateDoc(doc(db, 'members', id), { lifeNumber: deleteField() });
  } else {
    await updateDoc(doc(db, 'members', id), { lifeNumber: clean });
  }
}

export async function updateMemberField(
  id: string,
  field: 'position' | 'title' | 'memo',
  value: string
): Promise<void> {
  const clean = field === 'memo' ? value : value.trim();
  if (!clean) {
    await updateDoc(doc(db, 'members', id), { [field]: deleteField() });
  } else {
    const maxLen = field === 'memo' ? 50000 : field === 'position' ? 80 : 60;
    await updateDoc(doc(db, 'members', id), { [field]: clean.slice(0, maxLen) });
  }
}

export async function updateMemberPhoto(id: string, photo: MemberPhoto | null): Promise<void> {
  if (!photo) {
    await updateDoc(doc(db, 'members', id), { photo: deleteField() });
    return;
  }
  const clean: Record<string, unknown> = {
    fileId: photo.fileId,
    fileName: photo.fileName,
    url: photo.url,
  };
  if (photo.thumbnailUrl) clean.thumbnailUrl = photo.thumbnailUrl;
  if (photo.folderId) clean.folderId = photo.folderId;
  if (photo.folderName) clean.folderName = photo.folderName;
  if (photo.mimeType) clean.mimeType = photo.mimeType;
  if (typeof photo.size === 'number' && photo.size >= 0) clean.size = photo.size;
  if (typeof photo.uploadedAt === 'number' && photo.uploadedAt >= 0) clean.uploadedAt = photo.uploadedAt;
  if (photo.uploadedBy) clean.uploadedBy = photo.uploadedBy;
  await updateDoc(doc(db, 'members', id), { photo: clean });
}

export async function batchAssignMemberOrders(
  updates: { id: string; order: number }[]
): Promise<void> {
  for (let i = 0; i < updates.length; i += 400) {
    const batch = writeBatch(db);
    updates.slice(i, i + 400).forEach((u) => {
      batch.update(doc(db, 'members', u.id), { order: u.order });
    });
    await batch.commit();
  }
}

export async function batchPatchMembers(
  updates: { id: string; patch: Record<string, unknown> }[]
): Promise<void> {
  for (let i = 0; i < updates.length; i += 400) {
    const batch = writeBatch(db);
    updates.slice(i, i + 400).forEach((u) => {
      const firestorePatch: Record<string, unknown> = {};
      Object.entries(u.patch).forEach(([k, v]) => {
        firestorePatch[k] = v === undefined ? deleteField() : v;
      });
      batch.update(doc(db, 'members', u.id), firestorePatch);
    });
    await batch.commit();
  }
}

export async function shiftMembersToUnit(
  memberIds: string[],
  targetUnit: {
    id: string;
    projectId: string;
    areaId: string;
    ageId: string;
    groupId: string;
  },
  existingMembers?: Member[]
): Promise<void> {
  let nextOrder = existingMembers ? getNextMemberOrder(existingMembers, targetUnit.id) : null;
  for (let i = 0; i < memberIds.length; i += 400) {
    const batch = writeBatch(db);
    memberIds.slice(i, i + 400).forEach((id) => {
      const patch: Record<string, unknown> = {
        projectId: targetUnit.projectId,
        areaId: targetUnit.areaId,
        ageId: targetUnit.ageId,
        groupId: targetUnit.groupId,
        unitId: targetUnit.id,
      };
      if (nextOrder !== null) {
        patch.order = nextOrder;
        nextOrder += 1;
      }
      batch.update(doc(db, 'members', id), patch);
    });
    await batch.commit();
  }
}

export async function deleteMember(id: string, uid?: string): Promise<void> {
  if (uid) {
    await softDeleteMembers([id], uid);
  } else {
    await deleteDoc(doc(db, 'members', id));
  }
}

export async function updateUserAccess(
  targetUid: string,
  updates: {
    role?: CareUser['role'];
    canAddMembers?: boolean;
    canSignSJ?: boolean;
    canSignTeacher?: boolean;
    canSignLeader?: boolean;
    canSignOV?: boolean;
    assignments?: LeaderAssignment[];
    lifeNumberViewMemberIds?: string[];
    linkedMemberId?: string;
    linkedMemberName?: string;
    inputRule?: InputWindowRule | null;
    status?: CareUser['status'];
  }
): Promise<void> {
  const patch: Record<string, unknown> = { ...updates };
  if (updates.linkedMemberId === '') {
    patch.linkedMemberId = deleteField();
    patch.linkedMemberName = deleteField();
  }
  if (updates.inputRule === null) {
    patch.inputRule = deleteField();
  } else if (updates.inputRule) {
    const cleanRule: Record<string, unknown> = { mode: updates.inputRule.mode };
    if (updates.inputRule.mode === 'selected_dates') {
      if (updates.inputRule.startDate) cleanRule.startDate = updates.inputRule.startDate;
      if (updates.inputRule.endDate) cleanRule.endDate = updates.inputRule.endDate;
    }
    if (updates.inputRule.mode === 'selected_month' && updates.inputRule.monthKey) {
      cleanRule.monthKey = updates.inputRule.monthKey;
    }
    cleanRule.updatedAt = Date.now();
    patch.inputRule = cleanRule;
  }
  await updateDoc(doc(db, 'users', targetUid), patch);
}

export async function saveGlobalInputWindow(
  rule: InputWindowRule,
  uid: string
): Promise<void> {
  const cleanRule: Record<string, unknown> = {
    mode: rule.mode,
    updatedAt: Date.now(),
    updatedBy: uid,
  };
  if (rule.mode === 'selected_dates') {
    if (rule.startDate) cleanRule.startDate = rule.startDate;
    if (rule.endDate) cleanRule.endDate = rule.endDate;
  }
  if (rule.mode === 'selected_month' && rule.monthKey) {
    cleanRule.monthKey = rule.monthKey;
  }
  await setDoc(doc(db, 'config', 'inputWindow'), cleanRule);
}

export async function applyInputRuleToAllLeaders(
  rule: InputWindowRule,
  leaderUids: string[],
  adminUid: string
): Promise<void> {
  await saveGlobalInputWindow(rule, adminUid);
  for (let i = 0; i < leaderUids.length; i += 400) {
    const batch = writeBatch(db);
    leaderUids.slice(i, i + 400).forEach((uid) => {
      batch.update(doc(db, 'users', uid), { inputRule: deleteField() });
    });
    await batch.commit();
  }
}

/**
 * Resolves the actor's display name for stamping & audit fields.
 * Prefers the attached Members-list name (`linkedMemberId` -> live member name),
 * falling back to `linkedMemberName` and then Gmail `displayName`.
 */
export function resolveActorName(actor: CareUser, members?: Member[]): string {
  if (actor.linkedMemberId && members) {
    const found = members.find((m) => m.id === actor.linkedMemberId && !m.deleted);
    if (found?.name) return found.name;
  }
  if (actor.linkedMemberName && actor.linkedMemberName.trim()) {
    return actor.linkedMemberName.trim();
  }
  return actor.displayName || actor.email?.split('@')[0] || 'Leader';
}

export async function removeUserAccount(targetUid: string): Promise<void> {
  await deleteDoc(doc(db, 'users', targetUid));
}

export async function toggleAttendanceSlot(
  monthKey: string,
  member: Member,
  dateStr: string,
  slot: AttendanceSlot,
  nextValue: number | boolean | null,
  actor: CareUser
): Promise<void> {
  const recId = `${monthKey}_${member.id}`;
  const recRef = doc(db, 'records', recId);
  await setDoc(
    recRef,
    {
      id: recId,
      monthKey,
      memberId: member.id,
      projectId: member.projectId,
      areaId: member.areaId,
      ageId: member.ageId,
      groupId: member.groupId,
      unitId: member.unitId,
      attendance: {
        [dateStr]: {
          [slot]: nextValue === null ? false : nextValue,
        },
      },
      updatedAt: Date.now(),
      updatedBy: actor.uid,
      updatedByName: resolveActorName(actor),
    },
    { merge: true }
  );
  // Touch leader activity timestamp
  touchLastActive(actor.uid);
}

export async function saveAttendanceReason(
  monthKey: string,
  member: Member,
  field: 'reasonNonattendance' | 'reasonAttendance',
  value: string,
  actor: CareUser
): Promise<void> {
  const recId = `${monthKey}_${member.id}`;
  const recRef = doc(db, 'records', recId);
  const clean = value.trim().slice(0, 160);
  await setDoc(
    recRef,
    {
      id: recId,
      monthKey,
      memberId: member.id,
      projectId: member.projectId,
      areaId: member.areaId,
      ageId: member.ageId,
      groupId: member.groupId,
      unitId: member.unitId,
      [field]: clean || deleteField(),
      updatedAt: Date.now(),
      updatedBy: actor.uid,
      updatedByName: resolveActorName(actor),
    },
    { merge: true }
  );
  touchLastActive(actor.uid);
}

export async function toggleSabbathSchoolWeek(
  monthKey: string,
  member: Member,
  weekKey: string,
  nextValue: boolean,
  actor: CareUser
): Promise<void> {
  const recId = `${monthKey}_${member.id}`;
  const recRef = doc(db, 'records', recId);
  await setDoc(
    recRef,
    {
      id: recId,
      monthKey,
      memberId: member.id,
      projectId: member.projectId,
      areaId: member.areaId,
      ageId: member.ageId,
      groupId: member.groupId,
      unitId: member.unitId,
      sabbathSchool: {
        [weekKey]: nextValue,
      },
      updatedAt: Date.now(),
      updatedBy: actor.uid,
      updatedByName: resolveActorName(actor),
    },
    { merge: true }
  );
  touchLastActive(actor.uid);
}

export async function toggleTitheWeek(
  monthKey: string,
  member: Member,
  weekKey: string,
  nextValue: boolean,
  actor: CareUser
): Promise<void> {
  const recId = `${monthKey}_${member.id}`;
  const recRef = doc(db, 'records', recId);
  await setDoc(
    recRef,
    {
      id: recId,
      monthKey,
      memberId: member.id,
      projectId: member.projectId,
      areaId: member.areaId,
      ageId: member.ageId,
      groupId: member.groupId,
      unitId: member.unitId,
      tithe: {
        [weekKey]: nextValue,
      },
      updatedAt: Date.now(),
      updatedBy: actor.uid,
      updatedByName: resolveActorName(actor),
    },
    { merge: true }
  );
  touchLastActive(actor.uid);
}

export async function togglePreachingSlot(
  monthKey: string,
  member: Member,
  dayNum: number,
  slot: 'M' | 'A' | 'E',
  nextValue: number | boolean | null,
  actor: CareUser
): Promise<void> {
  const recId = `${monthKey}_${member.id}`;
  const recRef = doc(db, 'records', recId);
  await setDoc(
    recRef,
    {
      id: recId,
      monthKey,
      memberId: member.id,
      projectId: member.projectId,
      areaId: member.areaId,
      ageId: member.ageId,
      groupId: member.groupId,
      unitId: member.unitId,
      preaching: {
        [String(dayNum)]: {
          [slot]: nextValue === null ? false : nextValue,
        },
      },
      updatedAt: Date.now(),
      updatedBy: actor.uid,
      updatedByName: resolveActorName(actor),
    },
    { merge: true }
  );
  touchLastActive(actor.uid);
}

export async function saveVisitWeekItems(
  monthKey: string,
  member: Member,
  weekKey: string,
  items: VisitLogItem[],
  actor: CareUser
): Promise<void> {
  const recId = `${monthKey}_${member.id}`;
  const recRef = doc(db, 'records', recId);
  const weekPayload = buildVisitWeekEntry(items);

  await setDoc(
    recRef,
    {
      id: recId,
      monthKey,
      memberId: member.id,
      projectId: member.projectId,
      areaId: member.areaId,
      ageId: member.ageId,
      groupId: member.groupId,
      unitId: member.unitId,
      visits: {
        [weekKey]: weekPayload,
      },
      updatedAt: Date.now(),
      updatedBy: actor.uid,
      updatedByName: resolveActorName(actor),
    },
    { merge: true }
  );
  touchLastActive(actor.uid);
}

export async function saveVisitWeek(
  monthKey: string,
  member: Member,
  weekKey: string,
  entry: VisitWeekEntry,
  actor: CareUser
): Promise<void> {
  const items: VisitLogItem[] = Array.isArray(entry.entries)
    ? entry.entries
    : [{ id: 'legacy_0', ...entry }];
  await saveVisitWeekItems(monthKey, member, weekKey, items, actor);
}

export const EMPTY_ACADEMY_ROSTER: AcademyRoleRoster = {
  teacherMemberIds: [],
  leaderMemberIds: [],
  sjMemberIds: [],
  ovMemberIds: [],
};

export async function saveAcademyRoleRoster(
  roster: AcademyRoleRoster,
  actor: CareUser
): Promise<void> {
  const uniq = (arr?: string[]) =>
    Array.from(new Set((arr || []).map((x) => String(x || '').trim()).filter(Boolean))).slice(0, 500);
  await setDoc(doc(db, 'config', 'academyRoles'), {
    teacherMemberIds: uniq(roster.teacherMemberIds),
    leaderMemberIds: uniq(roster.leaderMemberIds),
    sjMemberIds: uniq(roster.sjMemberIds),
    ovMemberIds: uniq(roster.ovMemberIds),
    updatedAt: Date.now(),
    updatedBy: actor.uid,
  });
  touchLastActive(actor.uid);
}

/**
 * Syncs a user's linkedMemberId into/out of config/academyRoles for one role key
 * so appointing a user in Admin Panel immediately updates the Academy header roster.
 */
export async function syncMemberInAcademyRoster(
  roleKey: 'teacherMemberIds' | 'leaderMemberIds' | 'sjMemberIds' | 'ovMemberIds',
  memberId: string,
  present: boolean,
  actor: CareUser
): Promise<void> {
  const cleanId = (memberId || '').trim();
  if (!cleanId) return;
  const ref = doc(db, 'config', 'academyRoles');
  const snap = await getDoc(ref);
  const existing = (snap.exists() ? (snap.data() as Partial<AcademyRoleRoster>) : {}) || {};
  const currentList = Array.isArray(existing[roleKey]) ? existing[roleKey]! : [];
  const nextList = present
    ? Array.from(new Set([...currentList, cleanId]))
    : currentList.filter((id) => id !== cleanId);
  await saveAcademyRoleRoster(
    {
      teacherMemberIds: existing.teacherMemberIds || [],
      leaderMemberIds: existing.leaderMemberIds || [],
      sjMemberIds: existing.sjMemberIds || [],
      ovMemberIds: existing.ovMemberIds || [],
      [roleKey]: nextList,
    },
    actor
  );
}

export async function saveAcademySlot(
  academyType: 'elohim' | 'preachingAcademy',
  member: Member,
  itemKey: string,
  slotKey: AcademySlotKey,
  slotData: AcademySlotData,
  actor: CareUser,
  actorDisplayName?: string
): Promise<void> {
  const ref = doc(db, 'academies', member.id);
  await setDoc(
    ref,
    {
      memberId: member.id,
      projectId: member.projectId,
      areaId: member.areaId,
      ageId: member.ageId,
      groupId: member.groupId,
      unitId: member.unitId,
      [academyType]: {
        [itemKey]: {
          [slotKey]: slotData,
        },
      },
      updatedAt: Date.now(),
      updatedBy: actor.uid,
      updatedByName: actorDisplayName || resolveActorName(actor),
    },
    { merge: true }
  );
  touchLastActive(actor.uid);
}

export interface SaveRecommendationInput {
  member: Member;
  appliedPosition: string;
  appliedTitle?: string;
  targetAreaName?: string;
  targetGroup?: string;
  targetUnit?: string;
  qualifications?: string[];
  strengths?: string;
  reason: string;
}

export async function createRecommendation(
  input: SaveRecommendationInput,
  actor: CareUser
): Promise<string> {
  const now = Date.now();
  const payload = {
    memberId: input.member.id,
    memberName: input.member.name,
    lifeNumber: input.member.lifeNumber || '',
    projectId: input.member.projectId,
    areaId: input.member.areaId,
    ageId: input.member.ageId,
    groupId: input.member.groupId,
    unitId: input.member.unitId,
    currentPosition: input.member.position || '',
    currentTitle: input.member.title || '',
    appliedPosition: input.appliedPosition.trim().slice(0, 80),
    appliedTitle: (input.appliedTitle || '').trim().slice(0, 60),
    targetAreaName: (input.targetAreaName || '').trim().slice(0, 120),
    targetGroup: (input.targetGroup || '').trim().slice(0, 60),
    targetUnit: (input.targetUnit || '').trim().slice(0, 60),
    qualifications: (input.qualifications || []).slice(0, 12),
    strengths: (input.strengths || '').trim().slice(0, 2000),
    reason: input.reason.trim().slice(0, 5000),
    status: 'pending' as const,
    recommendedByUid: actor.uid,
    recommendedByName: resolveActorName(actor),
    createdAt: now,
    updatedAt: now,
  };
  const ref = await addDoc(collection(db, 'recommendations'), payload);
  touchLastActive(actor.uid);
  return ref.id;
}

export async function updateRecommendation(
  recId: string,
  patch: Partial<{
    appliedPosition: string;
    appliedTitle: string;
    targetAreaName: string;
    targetGroup: string;
    targetUnit: string;
    qualifications: string[];
    strengths: string;
    reason: string;
  }>
): Promise<void> {
  await updateDoc(doc(db, 'recommendations', recId), {
    ...patch,
    updatedAt: Date.now(),
  });
}

export async function reviewRecommendation(
  rec: {
    id: string;
    memberId: string;
    appliedPosition: string;
    appliedTitle?: string;
  },
  decision: 'approved' | 'rejected',
  adminNote: string,
  actor: CareUser,
  applyToMember: boolean
): Promise<void> {
  const now = Date.now();
  await updateDoc(doc(db, 'recommendations', rec.id), {
    status: decision,
    adminNote: adminNote.trim().slice(0, 1000),
    reviewedAt: now,
    reviewedBy: actor.uid,
    reviewedByName: resolveActorName(actor),
    updatedAt: now,
  });

  if (decision === 'approved' && applyToMember) {
    const memberPatch: Record<string, string> = {
      position: rec.appliedPosition,
    };
    if (rec.appliedTitle) {
      memberPatch.title = rec.appliedTitle;
    }
    await updateDoc(doc(db, 'members', rec.memberId), memberPatch);
    emitHierarchyRefresh();
  }
  touchLastActive(actor.uid);
}

export async function deleteRecommendation(recId: string): Promise<void> {
  await deleteDoc(doc(db, 'recommendations', recId));
}

export async function saveAttendanceTarget(
  monthKey: string,
  member: Member,
  patch: {
    note: string;
    goalWorship?: number | null;
    period?: import('../types/care').TargetPeriod;
    weekKey?: string;
    startDate?: string;
    endDate?: string;
    tasks?: import('../types/care').TargetTaskItem[];
  },
  actor: CareUser,
  isNew: boolean
): Promise<void> {
  const id = `${monthKey}_${member.id}`;
  const ref = doc(db, 'attendanceTargets', id);
  const now = Date.now();
  const payload: Record<string, unknown> = {
    id,
    monthKey,
    memberId: member.id,
    projectId: member.projectId,
    areaId: member.areaId,
    ageId: member.ageId,
    groupId: member.groupId,
    unitId: member.unitId,
    note: patch.note.trim().slice(0, 1000),
    updatedAt: now,
    updatedBy: actor.uid,
    updatedByName: resolveActorName(actor),
  };
  if (patch.goalWorship && patch.goalWorship >= 1 && patch.goalWorship <= 4) {
    payload.goalWorship = Math.round(patch.goalWorship);
  } else if (patch.goalWorship === null) {
    payload.goalWorship = deleteField();
  }
  if (patch.period) payload.period = patch.period;
  if (patch.weekKey !== undefined) payload.weekKey = patch.weekKey.slice(0, 10);
  if (patch.startDate !== undefined) payload.startDate = patch.startDate.slice(0, 10);
  if (patch.endDate !== undefined) payload.endDate = patch.endDate.slice(0, 10);
  if (patch.tasks !== undefined) payload.tasks = patch.tasks.slice(0, 30);
  if (isNew) {
    payload.createdAt = now;
    payload.createdBy = actor.uid;
    await setDoc(ref, payload);
  } else {
    await updateDoc(ref, payload);
  }
  touchLastActive(actor.uid);
}

export async function batchAddAttendanceTargets(
  monthKey: string,
  members: Member[],
  note: string,
  goalWorship: number | undefined,
  actor: CareUser,
  existingIds: Set<string>,
  periodSpec?: {
    period?: import('../types/care').TargetPeriod;
    weekKey?: string;
    startDate?: string;
    endDate?: string;
  }
): Promise<void> {
  if (members.length === 0) return;
  const now = Date.now();
  const cleanNote = note.trim().slice(0, 1000);
  const validGoal =
    goalWorship && goalWorship >= 1 && goalWorship <= 4 ? Math.round(goalWorship) : undefined;
  const ops = members.map((member) => {
    const id = `${monthKey}_${member.id}`;
    const ref = doc(db, 'attendanceTargets', id);
    const isExisting = existingIds.has(id);
    const data: Record<string, unknown> = {
      id,
      monthKey,
      memberId: member.id,
      projectId: member.projectId,
      areaId: member.areaId,
      ageId: member.ageId,
      groupId: member.groupId,
      unitId: member.unitId,
      note: cleanNote,
      updatedAt: now,
      updatedBy: actor.uid,
      updatedByName: resolveActorName(actor),
    };
    if (validGoal !== undefined) data.goalWorship = validGoal;
    if (periodSpec?.period) data.period = periodSpec.period;
    if (periodSpec?.weekKey !== undefined) data.weekKey = periodSpec.weekKey.slice(0, 10);
    if (periodSpec?.startDate !== undefined) data.startDate = periodSpec.startDate.slice(0, 10);
    if (periodSpec?.endDate !== undefined) data.endDate = periodSpec.endDate.slice(0, 10);
    if (!isExisting) {
      data.createdAt = now;
      data.createdBy = actor.uid;
    }
    return { ref, data, isExisting };
  });

  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    ops.slice(i, i + 400).forEach((op) => {
      if (op.isExisting) {
        // Avoid overwriting existing notes when re-adding silently unless user typed a note
        const updateData = { ...op.data };
        if (!cleanNote) delete updateData.note;
        batch.update(op.ref, updateData);
      } else {
        batch.set(op.ref, op.data);
      }
    });
    await batch.commit();
  }
  touchLastActive(actor.uid);
}

export async function removeAttendanceTarget(monthKey: string, memberId: string): Promise<void> {
  const id = `${monthKey}_${memberId}`;
  await deleteDoc(doc(db, 'attendanceTargets', id));
}

export async function saveCategoryTarget(
  category: import('../types/care').CategoryTargetKey,
  monthKey: string,
  member: Member,
  patch: {
    note: string;
    goalValue?: number | null;
    period?: import('../types/care').TargetPeriod;
    weekKey?: string;
    startDate?: string;
    endDate?: string;
    tasks?: import('../types/care').TargetTaskItem[];
  },
  actor: CareUser,
  isNew: boolean
): Promise<void> {
  const id = `${category}_${monthKey}_${member.id}`;
  const ref = doc(db, 'categoryTargets', id);
  const now = Date.now();
  const payload: Record<string, unknown> = {
    id,
    category,
    monthKey,
    memberId: member.id,
    projectId: member.projectId,
    areaId: member.areaId,
    ageId: member.ageId,
    groupId: member.groupId,
    unitId: member.unitId,
    note: patch.note.trim().slice(0, 1000),
    updatedAt: now,
    updatedBy: actor.uid,
    updatedByName: resolveActorName(actor),
  };
  if (patch.goalValue && patch.goalValue >= 1 && patch.goalValue <= 100) {
    payload.goalValue = Math.round(patch.goalValue);
  } else if (patch.goalValue === null) {
    payload.goalValue = deleteField();
  }
  if (patch.period) payload.period = patch.period;
  if (patch.weekKey !== undefined) payload.weekKey = patch.weekKey.slice(0, 10);
  if (patch.startDate !== undefined) payload.startDate = patch.startDate.slice(0, 10);
  if (patch.endDate !== undefined) payload.endDate = patch.endDate.slice(0, 10);
  if (patch.tasks !== undefined) payload.tasks = patch.tasks.slice(0, 30);
  if (isNew) {
    payload.createdAt = now;
    payload.createdBy = actor.uid;
    await setDoc(ref, payload);
  } else {
    await updateDoc(ref, payload);
  }
  touchLastActive(actor.uid);
}

export async function batchAddCategoryTargets(
  category: import('../types/care').CategoryTargetKey,
  monthKey: string,
  members: Member[],
  note: string,
  goalValue: number | undefined,
  actor: CareUser,
  existingIds: Set<string>,
  periodSpec?: {
    period?: import('../types/care').TargetPeriod;
    weekKey?: string;
    startDate?: string;
    endDate?: string;
  }
): Promise<void> {
  if (members.length === 0) return;
  const now = Date.now();
  const cleanNote = note.trim().slice(0, 1000);
  const validGoal =
    goalValue && goalValue >= 1 && goalValue <= 100 ? Math.round(goalValue) : undefined;
  const ops = members.map((member) => {
    const id = `${category}_${monthKey}_${member.id}`;
    const ref = doc(db, 'categoryTargets', id);
    const isExisting = existingIds.has(id);
    const data: Record<string, unknown> = {
      id,
      category,
      monthKey,
      memberId: member.id,
      projectId: member.projectId,
      areaId: member.areaId,
      ageId: member.ageId,
      groupId: member.groupId,
      unitId: member.unitId,
      note: cleanNote,
      updatedAt: now,
      updatedBy: actor.uid,
      updatedByName: resolveActorName(actor),
    };
    if (validGoal !== undefined) data.goalValue = validGoal;
    if (periodSpec?.period) data.period = periodSpec.period;
    if (periodSpec?.weekKey !== undefined) data.weekKey = periodSpec.weekKey.slice(0, 10);
    if (periodSpec?.startDate !== undefined) data.startDate = periodSpec.startDate.slice(0, 10);
    if (periodSpec?.endDate !== undefined) data.endDate = periodSpec.endDate.slice(0, 10);
    if (!isExisting) {
      data.createdAt = now;
      data.createdBy = actor.uid;
    }
    return { ref, data, isExisting };
  });

  for (let i = 0; i < ops.length; i += 400) {
    const batch = writeBatch(db);
    ops.slice(i, i + 400).forEach((op) => {
      if (op.isExisting) {
        const updateData = { ...op.data };
        if (!cleanNote) delete updateData.note;
        batch.update(op.ref, updateData);
      } else {
        batch.set(op.ref, op.data);
      }
    });
    await batch.commit();
  }
  touchLastActive(actor.uid);
}

export async function removeCategoryTarget(
  category: import('../types/care').CategoryTargetKey,
  monthKey: string,
  memberId: string
): Promise<void> {
  const id = `${category}_${monthKey}_${memberId}`;
  await deleteDoc(doc(db, 'categoryTargets', id));
}

export interface SaveStudyInput {
  member: Member;
  academy: string;
  academyLabel?: string;
  sectionLabel?: string;
  subjectKey: string;
  subjectLabel: string;
  date: string; // YYYY-MM-DD
  preacherId?: string;
  preacherName?: string;
  note?: string;
  source?: 'study' | 'target';
}

export async function createStudyEntry(
  input: SaveStudyInput,
  actor: CareUser
): Promise<string> {
  const now = Date.now();
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(input.date)
    ? input.date
    : new Date().toISOString().slice(0, 10);
  const monthKey = safeDate.slice(0, 7);
  const payload = {
    memberId: input.member.id,
    memberName: input.member.name,
    projectId: input.member.projectId,
    areaId: input.member.areaId,
    ageId: input.member.ageId,
    groupId: input.member.groupId,
    unitId: input.member.unitId,
    academy: input.academy.trim().slice(0, 64),
    ...(input.academyLabel ? { academyLabel: input.academyLabel.trim().slice(0, 120) } : {}),
    sectionLabel: (input.sectionLabel || '').slice(0, 120),
    subjectKey: input.subjectKey.slice(0, 64),
    subjectLabel: input.subjectLabel.slice(0, 240),
    date: safeDate,
    monthKey,
    preacherId: (input.preacherId || '').slice(0, 128),
    preacherName: (input.preacherName || '').slice(0, 120),
    note: (input.note || '').trim().slice(0, 1000),
    source: input.source || 'study',
    createdAt: now,
    createdBy: actor.uid,
    updatedAt: now,
    updatedBy: actor.uid,
    updatedByName: resolveActorName(actor),
  };
  const ref = await addDoc(collection(db, 'studies'), payload);
  touchLastActive(actor.uid);
  return ref.id;
}

export async function updateStudyEntry(
  studyId: string,
  patch: Partial<{
    academy: string;
    academyLabel: string;
    sectionLabel: string;
    subjectKey: string;
    subjectLabel: string;
    date: string;
    preacherId: string;
    preacherName: string;
    note: string;
  }>,
  actor: CareUser
): Promise<void> {
  const next: Record<string, unknown> = {
    ...patch,
    updatedAt: Date.now(),
    updatedBy: actor.uid,
    updatedByName: resolveActorName(actor),
  };
  if (patch.date && /^\d{4}-\d{2}-\d{2}$/.test(patch.date)) {
    next.monthKey = patch.date.slice(0, 7);
  }
  await updateDoc(doc(db, 'studies', studyId), next);
  touchLastActive(actor.uid);
}

export async function deleteStudyEntry(studyId: string): Promise<void> {
  await deleteDoc(doc(db, 'studies', studyId));
}

function slugifyCategoryId(label: string): string {
  const base = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `cat_${base || 'study'}_${suffix}`.slice(0, 64);
}

export async function createStudyCategory(
  input: { label: string; shortLabel?: string },
  actor: CareUser
): Promise<string> {
  const cleanLabel = input.label.trim().slice(0, 120);
  if (!cleanLabel) throw new Error('Category name is required.');
  const id = slugifyCategoryId(cleanLabel);
  const cleanShort = (input.shortLabel || cleanLabel.slice(0, 12)).trim().slice(0, 32);
  const payload: Record<string, unknown> = {
    id,
    label: cleanLabel,
    shortLabel: cleanShort,
    createdAt: Date.now(),
    createdBy: actor.uid,
  };
  await setDoc(doc(db, 'studyCategories', id), payload);
  touchLastActive(actor.uid);
  return id;
}

export async function deleteStudyCategory(categoryId: string): Promise<void> {
  await deleteDoc(doc(db, 'studyCategories', categoryId));
}

export async function createCustomStudySubject(
  input: {
    categoryId: string;
    categoryLabel?: string;
    sectionLabel?: string;
    subjectLabel: string;
  },
  actor: CareUser
): Promise<{ id: string; subjectKey: string }> {
  const cleanLabel = input.subjectLabel.trim().slice(0, 240);
  if (!cleanLabel) throw new Error('Subject title is required.');
  const cleanCatId = input.categoryId.trim().slice(0, 64);
  if (!cleanCatId) throw new Error('Category is required.');
  const cleanSection = (input.sectionLabel || 'Custom').trim().slice(0, 120) || 'Custom';
  const subjectKey = `CS_${Date.now().toString(36).toUpperCase()}_${Math.random()
    .toString(36)
    .slice(2, 5)
    .toUpperCase()}`.slice(0, 64);
  const payload: Record<string, unknown> = {
    categoryId: cleanCatId,
    ...(input.categoryLabel ? { categoryLabel: input.categoryLabel.trim().slice(0, 120) } : {}),
    sectionLabel: cleanSection,
    subjectKey,
    subjectLabel: cleanLabel,
    createdAt: Date.now(),
    createdBy: actor.uid,
  };
  const ref = await addDoc(collection(db, 'studySubjects'), payload);
  touchLastActive(actor.uid);
  return { id: ref.id, subjectKey };
}

export async function deleteCustomStudySubject(subjectId: string): Promise<void> {
  await deleteDoc(doc(db, 'studySubjects', subjectId));
}
