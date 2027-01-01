import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, doc, getDocs, onSnapshot, query, where } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { ensureUserProfile } from '../services/careService';
import type {
  AgeNode,
  AreaNode,
  CareUser,
  GroupNode,
  HierarchyState,
  InputWindowRule,
  Member,
  MemberAcademyRecord,
  MemberMonthRecord,
  PositionRecommendation,
  ProjectNode,
  UnitNode,
} from '../types/care';
import { DEFAULT_INPUT_WINDOW_RULE, resolveEffectiveInputRule } from '../utils/inputWindow';
import { formatMonthKey, shiftMonthKey } from '../utils/calendar';
import {
  BIG_HIERARCHY_TTL_MS,
  fastCacheSync,
  HIERARCHY_REFRESH_EVENT,
  loadBigHierarchyFromIdb,
  saveBigHierarchyToIdb,
} from '../utils/fastCache';
import {
  compareAges,
  compareAreas,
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
  pendingRecs: PositionRecommendation[];
  pendingRecByMember: Record<string, PositionRecommendation>;
  globalInputRule: InputWindowRule;
  effectiveInputRule: InputWindowRule;
  refreshHierarchy: () => Promise<void>;
  logout: () => Promise<void>;
}

const NATURAL_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const CareContext = createContext<CareContextValue | null>(null);

function readInitialMonthKey(): string {
  try {
    // Clear any legacy saved month so the app ALWAYS opens on the present month!
    localStorage.removeItem('care_month_key');
  } catch {}
  return formatMonthKey(new Date());
}

export const CareProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);

  // 0ms synchronous profile hydration (no spinner wait on refresh!)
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

  const [monthKey, setMonthKeyState] = useState<string>(readInitialMonthKey);
  const prevMonthKey = useMemo(() => shiftMonthKey(monthKey, -1), [monthKey]);

  // Tier 1: 0ms synchronous localStorage hydration for small hot slices
  const [projects, setProjects] = useState<ProjectNode[]>(() => fastCacheSync.getProjects());
  const [areas, setAreas] = useState<AreaNode[]>(() =>
    [...fastCacheSync.getAreas()].sort(compareAreas)
  );
  const [ages, setAges] = useState<AgeNode[]>(() => fastCacheSync.getAges());
  const [members, setMembers] = useState<Member[]>(() => fastCacheSync.getMembers());
  const [recordsByMember, setRecordsByMember] = useState<Record<string, MemberMonthRecord>>(() =>
    fastCacheSync.getRecords(monthKey)
  );
  const [prevRecordsByMember, setPrevRecordsByMember] = useState<
    Record<string, MemberMonthRecord>
  >(() => fastCacheSync.getRecords(prevMonthKey));
  const [academiesByMember, setAcademiesByMember] = useState<Record<string, MemberAcademyRecord>>(
    () => fastCacheSync.getAcademies()
  );

  // Tier 2: Single batched state for huge Groups & Units arrays (hydrated from single-key IDB!)
  const [bigHierarchy, setBigHierarchy] = useState<{
    groups: GroupNode[];
    units: UnitNode[];
  }>({ groups: [], units: [] });

  const [allUsers, setAllUsers] = useState<CareUser[]>([]);
  const [pendingRecs, setPendingRecs] = useState<PositionRecommendation[]>([]);
  const [globalInputRule, setGlobalInputRule] = useState<InputWindowRule>(DEFAULT_INPUT_WINDOW_RULE);
  const [dataLoading, setDataLoading] = useState<boolean>(
    () => fastCacheSync.getMembers().length === 0 && fastCacheSync.getProjects().length === 0
  );

  const bigHierarchyFetchingRef = useRef(false);
  const bigHierarchyCountRef = useRef<{ groups: number; units: number }>({ groups: 0, units: 0 });
  const retryTimerRef = useRef<number | null>(null);

  const setMonthKey = useCallback((key: string) => {
    setMonthKeyState(key);
    // Swap in cached records for the newly chosen month immediately (~1ms)
    setRecordsByMember(fastCacheSync.getRecords(key));
    setPrevRecordsByMember(fastCacheSync.getRecords(shiftMonthKey(key, -1)));
  }, []);

  // 0. Hydrate Groups & Units from fast single-key IndexedDB IMMEDIATELY on mount (~15–25ms)
  useEffect(() => {
    let cancelled = false;
    void loadBigHierarchyFromIdb().then((cached) => {
      if (cancelled) return;
      if (cached && (cached.groups.length > 0 || cached.units.length > 0)) {
        const sortedGroups = [...cached.groups].sort(compareGroups);
        const sortedUnits = [...cached.units].sort(compareUnits);
        bigHierarchyCountRef.current = {
          groups: sortedGroups.length,
          units: sortedUnits.length,
        };
        setBigHierarchy({ groups: sortedGroups, units: sortedUnits });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 1. Auth Listener + Non-blocking Profile Sync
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
        bigHierarchyCountRef.current = { groups: 0, units: 0 };
        fastCacheSync.clearAll();
        setAuthLoading(false);
        return;
      }

      // Guard against cross-account bleed: if a different user signed in, wipe previous cached profile/data
      setCareUser((prev) => {
        if (prev && prev.uid !== user.uid) {
          bigHierarchyCountRef.current = { groups: 0, units: 0 };
          fastCacheSync.clearAll();
          setProjects([]);
          setAreas([]);
          setAges([]);
          setBigHierarchy({ groups: [], units: [] });
          setMembers([]);
          setRecordsByMember({});
          setPrevRecordsByMember({});
          setAcademiesByMember({});
          setAllUsers([]);
          return null;
        }
        return prev;
      });

      unsubUserDoc = onSnapshot(
        doc(db, 'users', user.uid),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as CareUser;
            setCareUser(data);
            try {
              localStorage.setItem('care_cached_profile', JSON.stringify(data));
            } catch {}
          }
          setAuthLoading(false);
        },
        (err) => {
          console.error('User profile listener error:', err);
          setAuthLoading(false);
        }
      );

      // Non-blocking background sync (lastActiveAt throttled to 5 min)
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

  const isAuthorized = Boolean(
    careUser &&
      careUser.status !== 'inactive' &&
      (careUser.role === 'admin' || careUser.role === 'leader')
  );

  const isConfirmedMember = Boolean(
    careUser &&
      careUser.status !== 'inactive' &&
      careUser.role === 'member' &&
      Boolean(careUser.linkedMemberId)
  );
  const linkedMemberId = isConfirmedMember ? careUser?.linkedMemberId || '' : '';

  // Primitive session flags so `careUser` object updates (e.g. lastActiveAt)
  // NEVER tear down and recreate Firestore listeners!
  const hasSession = Boolean(firebaseUser || careUser);
  const hasFirebaseAuth = Boolean(firebaseUser);
  const canSyncFirestore = hasFirebaseAuth && isAuthorized;
  const canSyncMemberOnly = hasFirebaseAuth && isConfirmedMember && Boolean(linkedMemberId);

  // On-demand / stale-refresh fetcher for huge Groups & Units collections (with automatic retry!)
  const fetchBigHierarchy = useCallback(async (attempt = 0) => {
    if (bigHierarchyFetchingRef.current) return;
    bigHierarchyFetchingRef.current = true;
    try {
      const [gSnap, uSnap] = await Promise.all([
        getDocs(collection(db, 'groups')),
        getDocs(collection(db, 'units')),
      ]);
      const nextGroups = gSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<GroupNode, 'id'>) }))
        .sort(compareGroups);
      const nextUnits = uSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<UnitNode, 'id'>) }))
        .sort(compareUnits);

      bigHierarchyCountRef.current = { groups: nextGroups.length, units: nextUnits.length };
      // Single batched state update (1 render instead of 2!)
      setBigHierarchy({ groups: nextGroups, units: nextUnits });
      void saveBigHierarchyToIdb(nextGroups, nextUnits);
    } catch (err) {
      console.error('Failed to sync groups/units:', err);
      // Retry automatically if network/auth wasn't ready yet (max 2 retries)
      if (attempt < 2) {
        if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = window.setTimeout(() => {
          void fetchBigHierarchy(attempt + 1);
        }, attempt === 0 ? 2000 : 5000);
      }
    } finally {
      bigHierarchyFetchingRef.current = false;
    }
  }, []);

  // 2. Fast Real-Time Listeners for small/hot collections (projects, areas, ages, members)
  //    + Smart cached sync for huge groups & units collections (eliminates 9,200-doc boot storm!)
  useEffect(() => {
    if (!hasSession) {
      setProjects([]);
      setAreas([]);
      setAges([]);
      setBigHierarchy({ groups: [], units: [] });
      setMembers([]);
      setDataLoading(false);
      return;
    }

    if (!canSyncFirestore) return;

    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        collection(db, 'projects'),
        (snap) => {
          const next = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectNode, 'id'>) }))
            .sort((a, b) => NATURAL_COLLATOR.compare(a.name, b.name));
          setProjects(next);
          fastCacheSync.setProjects(next);
        },
        (err) => console.error('projects listener error:', err)
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'areas'),
        (snap) => {
          const next = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AreaNode, 'id'>) }))
            .sort(compareAreas);
          setAreas(next);
          fastCacheSync.setAreas(next);
        },
        (err) => console.error('areas listener error:', err)
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'ages'),
        (snap) => {
          const next = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AgeNode, 'id'>) }))
            .sort(compareAges);
          setAges(next);
          fastCacheSync.setAges(next);
        },
        (err) => console.error('ages listener error:', err)
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'members'),
        (snap) => {
          const next = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Member, 'id'>) }));
          setMembers(next);
          fastCacheSync.setMembers(next);
          setDataLoading(false);
        },
        (err) => {
          console.error('members listener error:', err);
          setDataLoading(false);
        }
      )
    );

    // Smart Groups/Units sync (NEVER leaves structure empty or stuck stale!):
    // - Always verify IDB actually has groups/units (never trust localStorage timestamp alone).
    // - If cache is missing or empty, fetch immediately from Firestore.
    // - If cache exists & is stale (>=2 min), refresh quietly in the background.
    // - Also re-check when returning to the tab if cache became stale.
    let timerId: number | null = null;
    const ensureBigSynced = () => {
      const lastSync = fastCacheSync.getBigHierarchySyncedAt();
      const ageMs = Date.now() - lastSync;
      const inMemoryReady =
        bigHierarchyCountRef.current.groups > 0 && bigHierarchyCountRef.current.units > 0;

      if (!inMemoryReady) {
        void loadBigHierarchyFromIdb().then((cached) => {
          if (cached && cached.groups.length > 0 && cached.units.length > 0) {
            const sortedGroups = [...cached.groups].sort(compareGroups);
            const sortedUnits = [...cached.units].sort(compareUnits);
            bigHierarchyCountRef.current = {
              groups: sortedGroups.length,
              units: sortedUnits.length,
            };
            setBigHierarchy({ groups: sortedGroups, units: sortedUnits });
            // If cached copy is stale, silently refresh from Firestore after first paint
            if (lastSync === 0 || ageMs >= BIG_HIERARCHY_TTL_MS) {
              if (timerId !== null) window.clearTimeout(timerId);
              timerId = window.setTimeout(() => {
                void fetchBigHierarchy();
              }, 800);
            }
          } else {
            // IDB is empty — fetch fresh immediately regardless of timestamp!
            void fetchBigHierarchy();
          }
        });
      } else if (lastSync === 0 || ageMs >= BIG_HIERARCHY_TTL_MS) {
        if (timerId !== null) window.clearTimeout(timerId);
        timerId = window.setTimeout(() => {
          void fetchBigHierarchy();
        }, 800);
      }
    };
    ensureBigSynced();

    // Immediately re-sync groups/units when Admin creates/renames/deletes/restores a node
    const onRefreshEvent = () => {
      void fetchBigHierarchy();
    };
    const onVisibility = () => {
      if (!document.hidden) ensureBigSynced();
    };
    window.addEventListener(HIERARCHY_REFRESH_EVENT, onRefreshEvent);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      if (retryTimerRef.current !== null) window.clearTimeout(retryTimerRef.current);
      window.removeEventListener(HIERARCHY_REFRESH_EVENT, onRefreshEvent);
      document.removeEventListener('visibilitychange', onVisibility);
      unsubs.forEach((u) => u());
    };
  }, [canSyncFirestore, hasSession, fetchBigHierarchy]);

  // 3. Monthly Records Listener (Current Month + Previous Month for comparison)
  useEffect(() => {
    if (!canSyncFirestore) return;

    const qCurr = query(collection(db, 'records'), where('monthKey', '==', monthKey));
    const unsubCurr = onSnapshot(
      qCurr,
      (snap) => {
        const map: Record<string, MemberMonthRecord> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as MemberMonthRecord;
          map[data.memberId] = { ...data, id: d.id };
        });
        setRecordsByMember(map);
        fastCacheSync.setRecords(monthKey, map);
      },
      (err) => console.error('records listener error:', err)
    );

    const qPrev = query(collection(db, 'records'), where('monthKey', '==', prevMonthKey));
    const unsubPrev = onSnapshot(
      qPrev,
      (snap) => {
        const map: Record<string, MemberMonthRecord> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as MemberMonthRecord;
          map[data.memberId] = { ...data, id: d.id };
        });
        setPrevRecordsByMember(map);
        fastCacheSync.setRecords(prevMonthKey, map);
      },
      (err) => console.error('prev records listener error:', err)
    );

    return () => {
      unsubCurr();
      unsubPrev();
    };
  }, [canSyncFirestore, monthKey, prevMonthKey]);

  // 3b. Academies Real-Time Listener (Elohim Academy & Preaching Academy)
  useEffect(() => {
    if (!canSyncFirestore) return;

    const unsub = onSnapshot(
      collection(db, 'academies'),
      (snap) => {
        const map: Record<string, MemberAcademyRecord> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as MemberAcademyRecord;
          map[d.id] = { ...data, memberId: d.id };
        });
        setAcademiesByMember(map);
        fastCacheSync.setAcademies(map);
      },
      (err) => console.error('academies listener error:', err)
    );
    return () => unsub();
  }, [canSyncFirestore]);

  // 3c. Member-Only Real-Time Listeners (strictly own member doc + same Main Zion names + own academy doc)
  useEffect(() => {
    if (!canSyncMemberOnly || !linkedMemberId) return;

    // Ensure no staff-only collections remain in memory for a member session
    setProjects([]);
    setAreas([]);
    setAges([]);
    setBigHierarchy({ groups: [], units: [] });
    setRecordsByMember({});
    setPrevRecordsByMember({});
    setAllUsers([]);
    setPendingRecs([]);
    setDataLoading(true);

    let unsubPeerMembers: (() => void) | null = null;
    let unsubPeerAcademies: (() => void) | null = null;
    let activeProjectId = '';

    const unsubMember = onSnapshot(
      doc(db, 'members', linkedMemberId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Omit<Member, 'id'>;
          if (data.deleted) {
            setMembers([]);
            setDataLoading(false);
            return;
          }
          const ownMember: Member = { id: snap.id, ...data };
          setMembers((prev) => {
            if (prev.length <= 1) return [ownMember];
            const idx = prev.findIndex((m) => m.id === ownMember.id);
            if (idx === -1) return [ownMember, ...prev];
            const next = [...prev];
            next[idx] = ownMember;
            return next;
          });
          setDataLoading(false);

          // Subscribe to same Main Zion members & academies so the member can search M1-M3 listeners
          // and view their own Listener Status across presenters in their Main Zion
          if (ownMember.projectId && ownMember.projectId !== activeProjectId) {
            activeProjectId = ownMember.projectId;
            if (unsubPeerMembers) {
              unsubPeerMembers();
              unsubPeerMembers = null;
            }
            if (unsubPeerAcademies) {
              unsubPeerAcademies();
              unsubPeerAcademies = null;
            }
            const qPeers = query(
              collection(db, 'members'),
              where('projectId', '==', ownMember.projectId)
            );
            unsubPeerMembers = onSnapshot(
              qPeers,
              (peerSnap) => {
                const list = peerSnap.docs
                  .map((d) => ({ id: d.id, ...(d.data() as Omit<Member, 'id'>) }))
                  .filter((m) => !m.deleted);
                setMembers(list.length > 0 ? list : [ownMember]);
              },
              (err) => {
                console.error('peer members listener error:', err);
              }
            );

            const qPeerAcademies = query(
              collection(db, 'academies'),
              where('projectId', '==', ownMember.projectId)
            );
            unsubPeerAcademies = onSnapshot(
              qPeerAcademies,
              (acSnap) => {
                const map: Record<string, MemberAcademyRecord> = {};
                acSnap.docs.forEach((d) => {
                  const rec = d.data() as MemberAcademyRecord;
                  map[d.id] = { ...rec, memberId: d.id };
                });
                setAcademiesByMember((prev) => ({
                  ...(prev[linkedMemberId] ? { [linkedMemberId]: prev[linkedMemberId] } : {}),
                  ...map,
                }));
              },
              (err) => {
                console.error('peer academies listener error:', err);
              }
            );
          }
        } else {
          setMembers([]);
          setDataLoading(false);
        }
      },
      (err) => {
        console.error('own member listener error:', err);
        setMembers([]);
        setDataLoading(false);
      }
    );

    const unsubAcademy = onSnapshot(
      doc(db, 'academies', linkedMemberId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as MemberAcademyRecord;
          setAcademiesByMember((prev) => ({
            ...prev,
            [linkedMemberId]: { ...data, memberId: linkedMemberId },
          }));
        } else {
          setAcademiesByMember((prev) => {
            if (!(linkedMemberId in prev)) return prev;
            const next = { ...prev };
            delete next[linkedMemberId];
            return next;
          });
        }
      },
      (err) => {
        console.error('own academy listener error:', err);
      }
    );

    return () => {
      unsubMember();
      if (unsubPeerMembers) unsubPeerMembers();
      if (unsubPeerAcademies) unsubPeerAcademies();
      unsubAcademy();
    };
  }, [canSyncMemberOnly, linkedMemberId]);

  // 4. All Users Listener (Admin only)
  useEffect(() => {
    if (!hasFirebaseAuth || careUser?.role !== 'admin') {
      setAllUsers([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as CareUser)
          .sort((a, b) => (b.lastActiveAt ?? 0) - (a.lastActiveAt ?? 0));
        setAllUsers(list);
      },
      (err) => console.error('users listener error:', err)
    );
    return () => unsub();
  }, [hasFirebaseAuth, careUser?.role]);

  // 4b. Live Pending Position Recommendations Listener (connects Cultivate <-> Admin <-> Members Position column!)
  useEffect(() => {
    if (!canSyncFirestore) {
      setPendingRecs([]);
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'recommendations'), where('status', '==', 'pending')),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<PositionRecommendation, 'id'>), id: d.id }))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setPendingRecs(list);
      },
      () => {
        setPendingRecs([]);
      }
    );
    return () => unsub();
  }, [canSyncFirestore]);

  // 5. Global Input Window Rule Listener (Real-time for all active staff!)
  useEffect(() => {
    if (!canSyncFirestore) return;
    const unsub = onSnapshot(
      doc(db, 'config', 'inputWindow'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as InputWindowRule;
          if (data?.mode) {
            setGlobalInputRule(data);
            return;
          }
        }
        setGlobalInputRule(DEFAULT_INPUT_WINDOW_RULE);
      },
      () => {
        // Default safely to This Week if doc not created yet
        setGlobalInputRule(DEFAULT_INPUT_WINDOW_RULE);
      }
    );
    return () => unsub();
  }, [canSyncFirestore]);

  const effectiveInputRule = useMemo(
    () => resolveEffectiveInputRule(careUser, globalInputRule),
    [careUser, globalInputRule]
  );

  const fullHierarchy = useMemo<HierarchyState>(() => {
    const base: HierarchyState = {
      projects,
      areas,
      ages,
      groups: bigHierarchy.groups,
      units: bigHierarchy.units,
      members,
    };
    if (members.length <= 1) return base;
    const cmp = createMemberCanonicalComparator(base);
    return {
      ...base,
      members: [...members].sort(cmp),
    };
  }, [projects, areas, ages, bigHierarchy, members]);

  const scopedHierarchy = useMemo(
    () => getScopedHierarchy(careUser, fullHierarchy),
    [careUser, fullHierarchy]
  );

  const logout = useCallback(async () => {
    bigHierarchyCountRef.current = { groups: 0, units: 0 };
    fastCacheSync.clearAll();
    await signOut(auth);
  }, []);

  const pendingRecByMember = useMemo(() => {
    const map: Record<string, PositionRecommendation> = {};
    for (const r of pendingRecs) {
      if (!map[r.memberId]) map[r.memberId] = r;
    }
    return map;
  }, [pendingRecs]);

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
      pendingRecs,
      pendingRecByMember,
      globalInputRule,
      effectiveInputRule,
      refreshHierarchy: fetchBigHierarchy,
      logout,
    }),
    [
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
      pendingRecs,
      pendingRecByMember,
      globalInputRule,
      effectiveInputRule,
      fetchBigHierarchy,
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
