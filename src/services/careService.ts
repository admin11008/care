import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type {
  AttendanceSlot,
  CareUser,
  HierarchyLevel,
  LeaderAssignment,
  Member,
} from '../types/care';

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
    await updateDoc(userRef, {
      lastActiveAt: now,
      displayName: firebaseUser.displayName || existing.displayName || 'Care Member',
      photoURL: firebaseUser.photoURL || existing.photoURL || '',
    });
    return { ...existing, lastActiveAt: now };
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

export async function createHierarchyNode(
  level: HierarchyLevel,
  payload: Record<string, unknown>,
  uid: string
): Promise<string> {
  const colName =
    level === 'project'
      ? 'projects'
      : level === 'area'
      ? 'areas'
      : level === 'age'
      ? 'ages'
      : level === 'group'
      ? 'groups'
      : 'units';

  const docRef = await addDoc(collection(db, colName), {
    ...payload,
    createdAt: Date.now(),
    createdBy: uid,
  });
  return docRef.id;
}

export async function renameHierarchyNode(
  level: HierarchyLevel,
  id: string,
  name: string
): Promise<void> {
  const colName =
    level === 'project'
      ? 'projects'
      : level === 'area'
      ? 'areas'
      : level === 'age'
      ? 'ages'
      : level === 'group'
      ? 'groups'
      : 'units';
  await updateDoc(doc(db, colName, id), { name: name.trim() });
}

export async function deleteHierarchyNode(level: HierarchyLevel, id: string): Promise<void> {
  const colName =
    level === 'project'
      ? 'projects'
      : level === 'area'
      ? 'areas'
      : level === 'age'
      ? 'ages'
      : level === 'group'
      ? 'groups'
      : 'units';
  await deleteDoc(doc(db, colName, id));
}

export async function createMember(
  data: Omit<Member, 'id' | 'createdAt' | 'createdBy'>,
  uid: string
): Promise<string> {
  const docRef = await addDoc(collection(db, 'members'), {
    ...data,
    active: true,
    createdAt: Date.now(),
    createdBy: uid,
  });
  return docRef.id;
}

export async function updateMember(id: string, data: Partial<Member>): Promise<void> {
  await updateDoc(doc(db, 'members', id), data);
}

export async function deleteMember(id: string): Promise<void> {
  await deleteDoc(doc(db, 'members', id));
}

export async function updateUserAccess(
  targetUid: string,
  updates: {
    role?: CareUser['role'];
    canAddMembers?: boolean;
    assignments?: LeaderAssignment[];
    status?: CareUser['status'];
  }
): Promise<void> {
  await updateDoc(doc(db, 'users', targetUid), updates);
}

export async function toggleAttendanceSlot(
  monthKey: string,
  member: Member,
  dateStr: string,
  slot: AttendanceSlot,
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
      attendance: {
        [dateStr]: {
          [slot]: nextValue,
        },
      },
      updatedAt: Date.now(),
      updatedBy: actor.uid,
      updatedByName: actor.displayName,
    },
    { merge: true }
  );
  // Touch leader activity timestamp
  updateDoc(doc(db, 'users', actor.uid), { lastActiveAt: Date.now() }).catch(() => {});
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
      updatedByName: actor.displayName,
    },
    { merge: true }
  );
  updateDoc(doc(db, 'users', actor.uid), { lastActiveAt: Date.now() }).catch(() => {});
}

export async function togglePreachingSlot(
  monthKey: string,
  member: Member,
  dayNum: number,
  slot: 'M' | 'A' | 'E',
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
      preaching: {
        [String(dayNum)]: {
          [slot]: nextValue,
        },
      },
      updatedAt: Date.now(),
      updatedBy: actor.uid,
      updatedByName: actor.displayName,
    },
    { merge: true }
  );
  updateDoc(doc(db, 'users', actor.uid), { lastActiveAt: Date.now() }).catch(() => {});
}
