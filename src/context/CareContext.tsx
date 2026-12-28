import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { ensureUserProfile } from '../services/careService';
import type {
  AgeNode,
  AreaNode,
  CareUser,
  GroupNode,
  HierarchyState,
  Member,
  MemberAcademyRecord,
  MemberMonthRecord,
  ProjectNode,
  UnitNode,
} from '../types/care';
import { formatMonthKey, shiftMonthKey } from '../utils/calendar';
import {
  compareAges,
  compareGroups,
  compareUnits,
  createMemberCanonicalComparator,
} from '../utils/ordering';
import { getScopedHierarchy, type ScopedView } from '../utils/scope';

interface CareContextValue {
  firebaseUser: User | null;
  careUser: CareUser | null;
  authLoading: boolean;
  dataLoading: boolean;
  monthKey: string;
  prevMonthKey: string;
  setMonthKey: (key: string) => void;
  fullHierarchy: HierarchyState;
  scopedHierarchy: ScopedView;
  recordsByMember: Record<string, MemberMonthRecord>;
  prevRecordsByMember: Record<string, MemberMonthRecord>;
  academiesByMember: Record<string, MemberAcademyRecord>;
  allUsers: CareUser[];
  logout: () => Promise<void>;
}

const CareContext = createContext<CareContextValue | null>(null);

export const CareProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  // Instant 0ms cached CareUser hydration (zero spinner wait on return visits!)
  const [careUser, setCareUser] = useState<CareUser | null>(() => {
    try {
      const raw = localStorage.getItem('care_cached_profile');
      if (raw) return JSON.parse(raw) as CareUser;
    } catch {}
    return null;
  });
  const [authLoading, setAuthLoading] = useState<boolean>(() => {
    try {
      return !localStorage.getItem('care_cached_profile');
    } catch {
      return true;
    }
  });
  const [dataLoading, setDataLoading] = useState(true);
  const [monthKey, setMonthKeyState] = useState(() => {
    try {
      const saved = localStorage.getItem('care_month_key');
      if (saved && /^\d{4}-(0[1-9]|1[0-2])$/.test(saved)) return saved;
    } catch {}
    return formatMonthKey(new Date());
  });

  const setMonthKey = (key: string) => {
    setMonthKeyState(key);
    try {
      localStorage.setItem('care_month_key', key);
    } catch {}
  };

  const [projects, setProjects] = useState<ProjectNode[]>([]);
  const [areas, setAreas] = useState<AreaNode[]>([]);
  const [ages, setAges] = useState<AgeNode[]>([]);
  const [groups, setGroups] = useState<GroupNode[]>([]);
  const [units, setUnits] = useState<UnitNode[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [recordsByMember, setRecordsByMember] = useState<Record<string, MemberMonthRecord>>({});
  const [prevRecordsByMember, setPrevRecordsByMember] = useState<Record<string, MemberMonthRecord>>({});
  const [academiesByMember, setAcademiesByMember] = useState<Record<string, MemberAcademyRecord>>({});
  const [allUsers, setAllUsers] = useState<CareUser[]>([]);
  const prevMonthKey = useMemo(() => shiftMonthKey(monthKey, -1), [monthKey]);

  // 1. Auth Listener + Profile Sync
  useEffect(() => {
    let unsubUserDoc: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (unsubUserDoc) {
        unsubUserDoc();
        unsubUserDoc = null;
      }
      setFirebaseUser(user);

      if (!user) {
        setCareUser(null);
        try {
          localStorage.removeItem('care_cached_profile');
        } catch {}
        setAuthLoading(false);
        return;
      }

      // Immediately subscribe to user doc (NO blocking await before listeners start!)
      unsubUserDoc = onSnapshot(doc(db, 'users', user.uid), (snap) => {
        if (snap.exists()) {
          const data = snap.data() as CareUser;
          setCareUser(data);
          try {
            localStorage.setItem('care_cached_profile', JSON.stringify(data));
          } catch {}
        }
        setAuthLoading(false);
      });

      // Run profile sync / lastActiveAt throttle in the background (non-blocking!)
      void ensureUserProfile({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
      }).catch((err) => {
        console.error('Background profile sync failed:', err);
      });
    });

    return () => {
      unsubAuth();
      if (unsubUserDoc) unsubUserDoc();
    };
  }, []);

  // 2. Hierarchy Real-Time Listeners (only when signed in & authorized)
  const isAuthorized = Boolean(
    careUser && careUser.status !== 'inactive' && (careUser.role === 'admin' || careUser.role === 'leader')
  );

  useEffect(() => {
    if (!isAuthorized) {
      setProjects([]);
      setAreas([]);
      setAges([]);
      setGroups([]);
      setUnits([]);
      setMembers([]);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    const unsubs: (() => void)[] = [];

    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    unsubs.push(
      onSnapshot(collection(db, 'projects'), (snap) => {
        setProjects(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectNode, 'id'>) }))
            .sort((a, b) => collator.compare(a.name, b.name))
        );
      })
    );

    unsubs.push(
      onSnapshot(collection(db, 'areas'), (snap) => {
        setAreas(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AreaNode, 'id'>) }))
            .sort((a, b) => collator.compare(a.name, b.name))
        );
      })
    );

    unsubs.push(
      onSnapshot(collection(db, 'ages'), (snap) => {
        setAges(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AgeNode, 'id'>) }))
            .sort(compareAges)
        );
      })
    );

    unsubs.push(
      onSnapshot(collection(db, 'groups'), (snap) => {
        setGroups(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<GroupNode, 'id'>) }))
            .sort(compareGroups)
        );
      })
    );

    unsubs.push(
      onSnapshot(collection(db, 'units'), (snap) => {
        setUnits(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<UnitNode, 'id'>) }))
            .sort(compareUnits)
        );
      })
    );

    unsubs.push(
      onSnapshot(collection(db, 'members'), (snap) => {
        setMembers(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Member, 'id'>) }))
        );
        setDataLoading(false);
      })
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [isAuthorized]);

  // 3. Monthly Records Listener (Current Month + Previous Month for comparison)
  useEffect(() => {
    if (!isAuthorized) {
      setRecordsByMember({});
      setPrevRecordsByMember({});
      return;
    }
    const qCurr = query(collection(db, 'records'), where('monthKey', '==', monthKey));
    const unsubCurr = onSnapshot(qCurr, (snap) => {
      const map: Record<string, MemberMonthRecord> = {};
      snap.docs.forEach((d) => {
        const data = d.data() as MemberMonthRecord;
        map[data.memberId] = { ...data, id: d.id };
      });
      setRecordsByMember(map);
    });

    const qPrev = query(collection(db, 'records'), where('monthKey', '==', prevMonthKey));
    const unsubPrev = onSnapshot(qPrev, (snap) => {
      const map: Record<string, MemberMonthRecord> = {};
      snap.docs.forEach((d) => {
        const data = d.data() as MemberMonthRecord;
        map[data.memberId] = { ...data, id: d.id };
      });
      setPrevRecordsByMember(map);
    });

    return () => {
      unsubCurr();
      unsubPrev();
    };
  }, [isAuthorized, monthKey, prevMonthKey]);

  // 3b. Academies Real-Time Listener (Elohim Academy & Preaching Academy)
  useEffect(() => {
    if (!isAuthorized) {
      setAcademiesByMember({});
      return;
    }
    const unsub = onSnapshot(collection(db, 'academies'), (snap) => {
      const map: Record<string, MemberAcademyRecord> = {};
      snap.docs.forEach((d) => {
        const data = d.data() as MemberAcademyRecord;
        map[d.id] = { ...data, memberId: d.id };
      });
      setAcademiesByMember(map);
    });
    return () => unsub();
  }, [isAuthorized]);

  // 4. All Users Listener (Admin only)
  useEffect(() => {
    if (careUser?.role !== 'admin') {
      setAllUsers([]);
      return;
    }
    const unsub = onSnapshot(collection(db, 'users'), (snap) => {
      const list = snap.docs
        .map((d) => d.data() as CareUser)
        .sort((a, b) => (b.lastActiveAt ?? 0) - (a.lastActiveAt ?? 0));
      setAllUsers(list);
    });
    return () => unsub();
  }, [careUser?.role]);

  const fullHierarchy = useMemo<HierarchyState>(() => {
    const base: HierarchyState = { projects, areas, ages, groups, units, members };
    const cmp = createMemberCanonicalComparator(base);
    return {
      ...base,
      members: [...members].sort(cmp),
    };
  }, [projects, areas, ages, groups, units, members]);

  const scopedHierarchy = useMemo(
    () => getScopedHierarchy(careUser, fullHierarchy),
    [careUser, fullHierarchy]
  );

  const logout = useCallback(async () => {
    try {
      localStorage.removeItem('care_cached_profile');
    } catch {}
    await signOut(auth);
  }, []);

  const contextValue = useMemo<CareContextValue>(
    () => ({
      firebaseUser,
      careUser,
      authLoading,
      dataLoading,
      monthKey,
      prevMonthKey,
      setMonthKey,
      fullHierarchy,
      scopedHierarchy,
      recordsByMember,
      prevRecordsByMember,
      academiesByMember,
      allUsers,
      logout,
    }),
    [
      firebaseUser,
      careUser,
      authLoading,
      dataLoading,
      monthKey,
      prevMonthKey,
      fullHierarchy,
      scopedHierarchy,
      recordsByMember,
      prevRecordsByMember,
      academiesByMember,
      allUsers,
      logout,
    ]
  );

  return <CareContext.Provider value={contextValue}>{children}</CareContext.Provider>;
};

export function useCare() {
  const ctx = useContext(CareContext);
  if (!ctx) throw new Error('useCare must be used inside CareProvider');
  return ctx;
}
