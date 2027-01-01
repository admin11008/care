import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isChunkLoadError, lazyWithRetry, reloadOnceForNewDeploy } from './utils/lazyWithRetry';
import { useCare } from './context/CareContext';
import { AuthScreen } from './components/AuthScreen';
import { CinematicSplash } from './components/CinematicSplash';
import { INITIAL_SCOPE, ScopeTabsBar, type ScopeSelection } from './components/ScopeTabsBar';
import { InstallPopup, usePwaInstall } from './components/InstallPrompt';
import { DesktopTabPopover, MobileTabSheet, type TabMenuItem } from './components/TabDropdownMenu';
import type { DashView } from './components/DashboardView';
import type { AdminSubTab } from './components/AdminPanel';
import type { ViewMode } from './components/ViewModeBar';
import { PrivacyShield } from './components/PrivacyShield';
import {
  CARE_JUMP_EVENT,
  OPEN_PROFILE_EVENT,
  type CareJumpPayload,
} from './utils/careEvents';
import { computeHistoricalOrderMap } from './utils/ordering';

// Code-split heavy views with automatic stale-chunk retry/reload after deploys!
const AnalyticsView = lazyWithRetry(() =>
  import('./components/AnalyticsView').then((m) => ({ default: m.AnalyticsView }))
);
const DashboardView = lazyWithRetry(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const AttendanceView = lazyWithRetry(() =>
  import('./components/AttendanceView').then((m) => ({ default: m.AttendanceView }))
);
const SabbathSchoolView = lazyWithRetry(() =>
  import('./components/SabbathSchoolView').then((m) => ({ default: m.SabbathSchoolView }))
);
const TitheView = lazyWithRetry(() =>
  import('./components/TitheView').then((m) => ({ default: m.TitheView }))
);
const PreachingView = lazyWithRetry(() =>
  import('./components/PreachingView').then((m) => ({ default: m.PreachingView }))
);
const AcademyView = lazyWithRetry(() =>
  import('./components/AcademyView').then((m) => ({ default: m.AcademyView }))
);
const StudyView = lazyWithRetry(() =>
  import('./components/StudyView').then((m) => ({ default: m.StudyView }))
);
const VisitView = lazyWithRetry(() =>
  import('./components/VisitView').then((m) => ({ default: m.VisitView }))
);
const MissionView = lazyWithRetry(() =>
  import('./components/MissionView').then((m) => ({ default: m.MissionView }))
);
const MembersView = lazyWithRetry(() =>
  import('./components/MembersView').then((m) => ({ default: m.MembersView }))
);
const CultivateView = lazyWithRetry(() =>
  import('./components/CultivateView').then((m) => ({ default: m.CultivateView }))
);
const AdminPanel = lazyWithRetry(() =>
  import('./components/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);
const MemberProfileModal = lazyWithRetry(() =>
  import('./components/MemberProfileModal').then((m) => ({ default: m.MemberProfileModal }))
);
const MemberAcademyPortal = lazyWithRetry(() =>
  import('./components/MemberAcademyPortal').then((m) => ({ default: m.MemberAcademyPortal }))
);

class ViewErrorBoundary extends React.Component<
  { children: React.ReactNode; resetKey: string },
  { hasError: boolean; isChunkErr: boolean }
> {
  state = { hasError: false, isChunkErr: false };

  static getDerivedStateFromError(error: unknown) {
    return { hasError: true, isChunkErr: isChunkLoadError(error) };
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, isChunkErr: false });
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="care-card rounded-3xl p-8 text-center space-y-3">
        <p className="text-sm font-black text-indigo-950">
          {this.state.isChunkErr
            ? 'New update available — reloading view'
            : 'Could not open this view'}
        </p>
        <p className="text-xs font-semibold text-slate-500">
          Tap reload to get the latest version immediately.
        </p>
        <button
          type="button"
          onClick={() => {
            if (!reloadOnceForNewDeploy()) window.location.reload();
          }}
          className="care-btn-primary px-5 py-2 rounded-xl text-xs font-extrabold text-white cursor-pointer"
        >
          Reload App
        </button>
      </div>
    );
  }
}

const TabFallback = () => (
  <div className="care-card rounded-3xl p-8 flex items-center justify-center gap-3 text-xs font-extrabold text-violet-800">
    <span className="w-4 h-4 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
    Loading...
  </div>
);
import type {
  AttendanceFocusBucket,
  AttendanceSubView,
  CategorySubView,
  CategorySubViewRequest,
  CategoryTargetKey,
  InputSubTab,
  MainTab,
  Member,
} from './types/care';
import { CATEGORY_FOCUS_CONFIGS } from './components/CategoryFocusTarget';
import { formatMonthTitle, shiftMonthKey } from './utils/calendar';
import {
  BarChart3,
  BookMarked,
  BookOpen,
  CalendarCheck2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Coins,
  Compass,
  Clock,
  Crosshair,
  Crown,
  Download,
  FolderTree,
  GraduationCap,
  HardDrive,
  Home,
  LayoutDashboard,
  LayoutGrid,
  List,
  LogOut,
  Megaphone,
  Moon,
  Sprout,
  Sun,
  Table2,
  Target,
  Trash2,
  Users,
} from 'lucide-react';

const STORAGE_KEYS = {
  tab: 'care_active_tab',
  inputSubTab: 'care_input_subtab',
  scope: 'care_scope_selection',
  missionBucket: 'care_mission_bucket',
  theme: 'care_theme',
};

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function App() {
  const { careUser, authLoading, monthKey, setMonthKey, scopedHierarchy, fullHierarchy, pendingRecs, logout } = useCare();
  const [activeTab, setActiveTabState] = useState<MainTab>(() => {
    const stored = readStored<MainTab>(STORAGE_KEYS.tab, 'dashboard');
    return stored === 'analytics' ? 'dashboard' : stored;
  });
  const [dashboardMode, setDashboardMode] = useState<'all_status' | 'category'>(() => {
    const stored = readStored<MainTab>(STORAGE_KEYS.tab, 'dashboard');
    return stored === 'analytics' ? 'category' : 'all_status';
  });
  const [inputSubTab, setInputSubTabState] = useState<InputSubTab>(() =>
    readStored<InputSubTab>(STORAGE_KEYS.inputSubTab, 'attendance')
  );
  const [analyticsCategory, setAnalyticsCategory] = useState<InputSubTab>('attendance');
  const [scope, setScopeState] = useState<ScopeSelection>(() =>
    readStored<ScopeSelection>(STORAGE_KEYS.scope, INITIAL_SCOPE)
  );
  const [missionBucket, setMissionBucketState] = useState<string>(() =>
    readStored<string>(STORAGE_KEYS.missionBucket, '0w')
  );
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.theme) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [showSplash, setShowSplash] = useState(true);
  const [splashKey, setSplashKey] = useState(0);
  const handleSplashDone = useCallback(() => setShowSplash(false), []);
  const pwa = usePwaInstall();

  // Cross-tab dropdown menu state & sub-view jump requests
  const [openDesktopMenu, setOpenDesktopMenu] = useState<{
    tab: MainTab;
    rect: DOMRect;
  } | null>(null);
  const [openDesktopSubMenu, setOpenDesktopSubMenu] = useState<{
    tab: MainTab;
    itemId: string;
    rect: DOMRect;
  } | null>(null);
  const [openMobileMenu, setOpenMobileMenu] = useState<MainTab | null>(null);
  const [requestedDashView, setRequestedDashView] = useState<{ view: DashView; ts: number } | null>(null);
  const [requestedMissionBucket, setRequestedMissionBucket] = useState<{ id: string; ts: number } | null>(null);
  const [requestedMembersView, setRequestedMembersView] = useState<{ mode: ViewMode; ts: number } | null>(null);
  const [requestedAdminSubTab, setRequestedAdminSubTab] = useState<{ tab: AdminSubTab; ts: number } | null>(null);
  const [requestedAttView, setRequestedAttView] = useState<{
    view: AttendanceSubView;
    focusBucket?: AttendanceFocusBucket;
    ts: number;
  } | null>(null);
  const [requestedCatViews, setRequestedCatViews] = useState<
    Partial<Record<CategoryTargetKey, CategorySubViewRequest>>
  >({});
  const [globalProfileMember, setGlobalProfileMember] = useState<Member | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const hoverOpenedAtRef = useRef<number>(0);

  const cancelHoverClose = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }, []);

  const scheduleHoverClose = useCallback(() => {
    cancelHoverClose();
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setOpenDesktopMenu(null);
      setOpenDesktopSubMenu(null);
      hoverCloseTimerRef.current = null;
    }, 160);
  }, [cancelHoverClose]);

  useEffect(() => () => cancelHoverClose(), [cancelHoverClose]);

  const { displayOrderById } = useMemo(
    () => computeHistoricalOrderMap(fullHierarchy.members),
    [fullHierarchy.members]
  );

  // Global listeners: clickable member names & clickable status chips anywhere in the site
  useEffect(() => {
    const onOpenProfile = (e: Event) => {
      const target = (e as CustomEvent<Member>).detail;
      if (!target) return;
      const latest = fullHierarchy.members.find((m) => m.id === target.id) || target;
      setGlobalProfileMember(latest);
    };
    const onJump = (e: Event) => {
      const payload = (e as CustomEvent<CareJumpPayload>).detail;
      if (!payload?.tab) return;
      if (payload.inputSubTab) {
        setInputSubTabState(payload.inputSubTab);
        try {
          localStorage.setItem(STORAGE_KEYS.inputSubTab, JSON.stringify(payload.inputSubTab));
        } catch {}
      }
      setActiveTabState(payload.tab);
      try {
        localStorage.setItem(STORAGE_KEYS.tab, JSON.stringify(payload.tab));
      } catch {}
      setOpenDesktopMenu(null);
      setOpenDesktopSubMenu(null);
      setOpenMobileMenu(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener(OPEN_PROFILE_EVENT, onOpenProfile);
    window.addEventListener(CARE_JUMP_EVENT, onJump);
    return () => {
      window.removeEventListener(OPEN_PROFILE_EVENT, onOpenProfile);
      window.removeEventListener(CARE_JUMP_EVENT, onJump);
    };
  }, [fullHierarchy.members]);

  // Replay cinematic intro EVERY time the app is reopened (bfcache restore or returning from background)
  useEffect(() => {
    let hiddenAt: number | null = null;
    const replaySplash = () => {
      setSplashKey((k) => k + 1);
      setShowSplash(true);
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) replaySplash();
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
      } else if (hiddenAt !== null && Date.now() - hiddenAt >= 15000) {
        hiddenAt = null;
        replaySplash();
      } else {
        hiddenAt = null;
      }
    };
    window.addEventListener('pageshow', onPageShow);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch {}
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#0F0B26' : '#2E1065');
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  const setActiveTab = (next: MainTab) => {
    setActiveTabState(next);
    try {
      localStorage.setItem(STORAGE_KEYS.tab, JSON.stringify(next));
    } catch {}
  };

  const setInputSubTab = (next: InputSubTab) => {
    setInputSubTabState(next);
    try {
      localStorage.setItem(STORAGE_KEYS.inputSubTab, JSON.stringify(next));
    } catch {}
  };

  const setScope = (next: ScopeSelection) => {
    setScopeState(next);
    try {
      localStorage.setItem(STORAGE_KEYS.scope, JSON.stringify(next));
    } catch {}
  };

  // Auto-sanitize saved `scope` against the current user's `scopedHierarchy`
  // so an old/stale/reassigned scope in localStorage NEVER hides members from an appointed leader!
  useEffect(() => {
    if (!careUser) {
      setScopeState(INITIAL_SCOPE);
      return;
    }
    if (scopedHierarchy.projects.length === 0 && scopedHierarchy.members.length === 0) return;

    const projIds = new Set(scopedHierarchy.projects.map((p) => p.id));
    const areaMap = new Map(scopedHierarchy.areas.map((a) => [a.id, a]));
    const ageMap = new Map(scopedHierarchy.ages.map((ag) => [ag.id, ag]));
    const groupMap = new Map(scopedHierarchy.groups.map((g) => [g.id, g]));
    const unitMap = new Map(scopedHierarchy.units.map((u) => [u.id, u]));
    const groupsReady = scopedHierarchy.groups.length > 0;
    const unitsReady = scopedHierarchy.units.length > 0;

    setScopeState((prev) => {
      let next = prev;
      const update = (patch: Partial<ScopeSelection>) => {
        next = { ...next, ...patch };
      };

      if (next.projectId !== 'all' && !projIds.has(next.projectId)) {
        update({ projectId: 'all', areaId: 'all', ageId: 'all', groupId: 'all', unitId: 'all' });
      }
      if (next.areaId !== 'all') {
        const a = areaMap.get(next.areaId);
        if (!a || (next.projectId !== 'all' && a.projectId !== next.projectId)) {
          update({ areaId: 'all', ageId: 'all', groupId: 'all', unitId: 'all' });
        }
      }
      if (next.ageId !== 'all') {
        const ag = ageMap.get(next.ageId);
        if (
          !ag ||
          (next.projectId !== 'all' && ag.projectId !== next.projectId) ||
          (next.areaId !== 'all' && ag.areaId !== next.areaId)
        ) {
          update({ ageId: 'all', groupId: 'all', unitId: 'all' });
        }
      }
      if (next.groupId !== 'all' && groupsReady) {
        const g = groupMap.get(next.groupId);
        if (
          !g ||
          (next.projectId !== 'all' && g.projectId !== next.projectId) ||
          (next.areaId !== 'all' && g.areaId !== next.areaId) ||
          (next.ageId !== 'all' && g.ageId !== next.ageId)
        ) {
          update({ groupId: 'all', unitId: 'all' });
        }
      }
      if (next.unitId !== 'all' && unitsReady) {
        const u = unitMap.get(next.unitId);
        if (
          !u ||
          (next.projectId !== 'all' && u.projectId !== next.projectId) ||
          (next.areaId !== 'all' && u.areaId !== next.areaId) ||
          (next.ageId !== 'all' && u.ageId !== next.ageId) ||
          (next.groupId !== 'all' && u.groupId !== next.groupId)
        ) {
          update({ unitId: 'all' });
        }
      }

      if (next !== prev) {
        try {
          localStorage.setItem(STORAGE_KEYS.scope, JSON.stringify(next));
        } catch {}
        return next;
      }
      return prev;
    });
  }, [careUser, scopedHierarchy]);

  const setMissionBucket = (next: string) => {
    setMissionBucketState(next);
    try {
      localStorage.setItem(STORAGE_KEYS.missionBucket, JSON.stringify(next));
    } catch {}
  };

  if (authLoading) {
    return showSplash ? (
      <CinematicSplash key={splashKey} onDone={handleSplashDone} />
    ) : (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">
        <div className="w-16 h-16 rounded-3xl overflow-hidden shadow-lg border-2 border-amber-400">
          <img src="/care-icon.svg?v=3" alt="Care" className="w-full h-full" />
        </div>
        <p className="text-sm font-extrabold care-gradient-text">Loading Care...</p>
      </div>
    );
  }

  if (!careUser) {
    return (
      <>
        {showSplash && <CinematicSplash key={splashKey} onDone={handleSplashDone} />}
        <AuthScreen
          onInstallClick={pwa.canInstall ? pwa.triggerInstall : undefined}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <InstallPopup
          open={pwa.showPopup}
          ios={pwa.ios}
          hasNativePrompt={pwa.hasNativePrompt}
          showManualGuide={pwa.showManualGuide}
          onInstall={pwa.triggerInstall}
          onDismiss={pwa.dismissPopup}
        />
      </>
    );
  }

  // Pending, unlinked member, or Inactive user view
  if (
    careUser.role === 'pending' ||
    careUser.status === 'inactive' ||
    (careUser.role === 'member' && !careUser.linkedMemberId)
  ) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="max-w-md w-full care-card rounded-3xl p-8 text-center space-y-4 animate-pop">
          <div className="w-16 h-16 rounded-3xl mx-auto overflow-hidden shadow-md border-2 border-white">
            <img src="/care-icon.svg?v=3" alt="Care" className="w-full h-full" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-700 text-xs font-extrabold">
            <Clock className="w-3.5 h-3.5" />
            {careUser.status === 'inactive' ? 'Account Inactive' : 'Waiting for Confirmation'}
          </div>
          <h2 className="text-xl font-extrabold text-slate-800">
            Welcome, {careUser.displayName}!
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            {careUser.status === 'inactive' ? (
              <>
                Your account (<span className="font-bold text-slate-700">{careUser.email}</span>) is
                currently inactive. Please contact your Admin to reactivate access.
              </>
            ) : (
              <>
                Your account (<span className="font-bold text-slate-700">{careUser.email}</span>) is
                signed in and waiting for Admin confirmation. Once your Admin connects your account
                to your name in the <strong>Members</strong> list, your{' '}
                <strong>Elohim Academy</strong> &amp; <strong>Preaching Academy</strong> status will
                open automatically.
              </>
            )}
          </p>
          <button
            type="button"
            onClick={logout}
            className="w-full py-3 rounded-2xl bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  // Confirmed Member view (ONLY their own Elohim Academy & Preaching Academy status)
  if (careUser.role === 'member') {
    return (
      <>
        {showSplash && <CinematicSplash key={splashKey} onDone={handleSplashDone} />}
        <Suspense fallback={<TabFallback />}>
          <MemberAcademyPortal
            theme={theme}
            onToggleTheme={toggleTheme}
            onInstallClick={pwa.canInstall ? pwa.triggerInstall : undefined}
          />
        </Suspense>
        <PrivacyShield enabled={Boolean(careUser)} isAdmin={false} userEmail={careUser.email} />
        <InstallPopup
          open={pwa.showPopup}
          ios={pwa.ios}
          hasNativePrompt={pwa.hasNativePrompt}
          showManualGuide={pwa.showManualGuide}
          onInstall={pwa.triggerInstall}
          onDismiss={pwa.dismissPopup}
        />
      </>
    );
  }

  const isAdmin = careUser.role === 'admin';

  const inputSectionMeta: { id: InputSubTab; label: string; sublabel: string; icon: React.ReactNode; badge: string }[] = [
    { id: 'attendance', label: 'Attendance', sublabel: 'Tuesday & Saturday', icon: <CalendarCheck2 className="w-4 h-4" />, badge: 'from-violet-700 to-purple-800' },
    { id: 'sabbath_school', label: 'Sabbath School', sublabel: 'Weekly attendance', icon: <BookMarked className="w-4 h-4" />, badge: 'from-purple-700 via-fuchsia-700 to-indigo-800' },
    { id: 'tithe', label: 'Tithe', sublabel: 'Weekly status', icon: <Coins className="w-4 h-4" />, badge: 'from-amber-600 to-orange-600' },
    { id: 'preaching', label: 'Preaching', sublabel: 'Daily M / A / E codes', icon: <Megaphone className="w-4 h-4" />, badge: 'from-sky-600 to-blue-700' },
    { id: 'elohim', label: 'Elohim Academy', sublabel: 'Levels 1–5 & Staff of Moses', icon: <GraduationCap className="w-4 h-4" />, badge: 'from-indigo-900 via-purple-800 to-pink-700' },
    { id: 'preaching_academy', label: 'Preaching Academy', sublabel: 'Books 1–8', icon: <BookOpen className="w-4 h-4" />, badge: 'from-teal-700 via-emerald-700 to-sky-700' },
    { id: 'study', label: 'Study', sublabel: 'Date, Preacher & Subject', icon: <GraduationCap className="w-4 h-4" />, badge: 'from-indigo-950 via-purple-800 to-teal-700' },
    { id: 'visit', label: 'Visit', sublabel: 'Visitors & Unity Visit', icon: <Home className="w-4 h-4" />, badge: 'from-rose-700 via-pink-700 to-purple-800' },
  ];

  const getTabMenuItems = (tab: MainTab): TabMenuItem[] => {
    const now = Date.now();
    if (tab === 'dashboard') {
      const openAllStatus = (view: DashView) => {
        setDashboardMode('all_status');
        setActiveTab('dashboard');
        setRequestedDashView({ view, ts: now });
      };
      const openCategory = (cat: InputSubTab) => {
        setAnalyticsCategory(cat);
        setDashboardMode('category');
        setActiveTab('dashboard');
      };
      return [
        {
          id: 'all_status',
          label: 'All Status',
          sublabel: 'Overview, Charts, Compare & Units',
          icon: <LayoutDashboard className="w-4 h-4" />,
          active: activeTab === 'dashboard' && dashboardMode === 'all_status',
          defaultExpanded: activeTab === 'dashboard' && dashboardMode === 'all_status',
          onSelect: () => openAllStatus(requestedDashView?.view || 'overview'),
          children: [
            {
              id: 'overview',
              label: 'Overview & KPIs',
              sublabel: 'Full dashboard summary',
              icon: <LayoutDashboard className="w-4 h-4" />,
              active:
                activeTab === 'dashboard' &&
                dashboardMode === 'all_status' &&
                (!requestedDashView || requestedDashView.view === 'overview'),
              onSelect: () => openAllStatus('overview'),
            },
            {
              id: 'charts',
              label: 'Charts & Graphs',
              sublabel: 'Trends & breakdowns',
              icon: <BarChart3 className="w-4 h-4" />,
              active:
                activeTab === 'dashboard' &&
                dashboardMode === 'all_status' &&
                requestedDashView?.view === 'charts',
              onSelect: () => openAllStatus('charts'),
            },
            {
              id: 'compare',
              label: 'Month Compare',
              sublabel: 'Last vs This month',
              icon: <Clock className="w-4 h-4" />,
              active:
                activeTab === 'dashboard' &&
                dashboardMode === 'all_status' &&
                requestedDashView?.view === 'compare',
              onSelect: () => openAllStatus('compare'),
            },
            {
              id: 'table',
              label: 'Units Table',
              sublabel: 'Row-by-row breakdown',
              icon: <Table2 className="w-4 h-4" />,
              active:
                activeTab === 'dashboard' &&
                dashboardMode === 'all_status' &&
                requestedDashView?.view === 'table',
              onSelect: () => openAllStatus('table'),
            },
            {
              id: 'cards',
              label: 'Unit Cards',
              sublabel: 'Visual cards grid',
              icon: <LayoutGrid className="w-4 h-4" />,
              active:
                activeTab === 'dashboard' &&
                dashboardMode === 'all_status' &&
                requestedDashView?.view === 'cards',
              onSelect: () => openAllStatus('cards'),
            },
          ],
        },
        {
          id: 'category',
          label: 'Category',
          sublabel: '7 Category Analytics & Trends',
          icon: <BarChart3 className="w-4 h-4" />,
          active: activeTab === 'dashboard' && dashboardMode === 'category',
          defaultExpanded: activeTab === 'dashboard' && dashboardMode === 'category',
          onSelect: () => openCategory(analyticsCategory),
          children: inputSectionMeta
            .filter((s) => s.id !== 'study')
            .map((s) => ({
            id: `cat_${s.id}`,
            label: s.label,
            sublabel: s.sublabel,
            icon: s.icon,
            active:
              activeTab === 'dashboard' &&
              dashboardMode === 'category' &&
              analyticsCategory === s.id,
            onSelect: () => openCategory(s.id),
          })),
        },
      ];
    }
    if (tab === 'input') {
      const jumpToAttendance = (view: AttendanceSubView, focusBucket?: AttendanceFocusBucket) => {
        setInputSubTab('attendance');
        setActiveTab('input');
        setRequestedAttView({ view, focusBucket, ts: Date.now() });
      };
      const curAttView: AttendanceSubView = requestedAttView?.view || 'input';
      const curFocusBucket: AttendanceFocusBucket = requestedAttView?.focusBucket || '1w';
      return inputSectionMeta.map((s) => {
        if (s.id === 'attendance') {
          return {
            id: s.id,
            label: s.label,
            sublabel: s.sublabel,
            icon: s.icon,
            active: activeTab === 'input' && inputSubTab === 'attendance',
            defaultExpanded: activeTab === 'input' && inputSubTab === 'attendance',
            onSelect: () => jumpToAttendance('input'),
            children: [
              {
                id: 'att_input',
                label: 'Input Table',
                sublabel: 'Tuesday & Saturday grid',
                icon: <Table2 className="w-3.5 h-3.5" />,
                active:
                  activeTab === 'input' &&
                  inputSubTab === 'attendance' &&
                  curAttView === 'input',
                onSelect: () => jumpToAttendance('input'),
              },
              {
                id: 'att_focus',
                label: 'Focus',
                sublabel: 'Auto from this month Total',
                icon: <Crosshair className="w-3.5 h-3.5" />,
                active:
                  activeTab === 'input' &&
                  inputSubTab === 'attendance' &&
                  curAttView === 'focus',
                defaultExpanded: true,
                onSelect: () => jumpToAttendance('focus', curFocusBucket),
                children: (
                  [
                    ['1w', 'For 1 Worship : 0 Worship', '0 Worship list'],
                    ['2w', 'For 2 Worship : 1 Worship', '1 Worship list'],
                    ['3w', 'For 3 Worship : 2 Worship', '2 Worship list'],
                    ['4w', 'For 4 Worship : 3 Worship', '3 Worship list'],
                  ] as [AttendanceFocusBucket, string, string][]
                ).map(([fb, lbl, sub]) => ({
                  id: `att_focus_${fb}`,
                  label: lbl,
                  sublabel: sub,
                  active:
                    activeTab === 'input' &&
                    inputSubTab === 'attendance' &&
                    curAttView === 'focus' &&
                    curFocusBucket === fb,
                  onSelect: () => jumpToAttendance('focus', fb),
                })),
              },
              {
                id: 'att_target',
                label: 'Target',
                sublabel: 'Select Members & Note',
                icon: <Target className="w-3.5 h-3.5" />,
                active:
                  activeTab === 'input' &&
                  inputSubTab === 'attendance' &&
                  curAttView === 'target',
                onSelect: () => jumpToAttendance('target'),
              },
            ],
          };
        }
        const catKey = s.id as CategoryTargetKey;
        const cfg = CATEGORY_FOCUS_CONFIGS[catKey];
        const curReq = requestedCatViews[catKey];
        const curView: CategorySubView = curReq?.view || 'input';
        const curBucket = curReq?.focusBucket || cfg.buckets[0].id;
        const jumpCat = (view: CategorySubView, focusBucket?: string) => {
          setInputSubTab(s.id);
          setActiveTab('input');
          setRequestedCatViews((prev) => ({
            ...prev,
            [catKey]: { view, focusBucket, ts: Date.now() },
          }));
        };
        return {
          id: s.id,
          label: s.label,
          sublabel: s.sublabel,
          icon: s.icon,
          active: activeTab === 'input' && inputSubTab === s.id,
          defaultExpanded: activeTab === 'input' && inputSubTab === s.id,
          onSelect: () => jumpCat('input'),
          children: [
            {
              id: `${catKey}_input`,
              label: 'Input Table',
              sublabel: s.sublabel,
              icon: <Table2 className="w-3.5 h-3.5" />,
              active: activeTab === 'input' && inputSubTab === s.id && curView === 'input',
              onSelect: () => jumpCat('input'),
            },
            {
              id: `${catKey}_focus`,
              label: 'Focus',
              sublabel: cfg.autoSubtitle,
              icon: <Crosshair className="w-3.5 h-3.5" />,
              active: activeTab === 'input' && inputSubTab === s.id && curView === 'focus',
              defaultExpanded: activeTab === 'input' && inputSubTab === s.id && curView === 'focus',
              onSelect: () => jumpCat('focus', curBucket),
              children: cfg.buckets.map((b) => ({
                id: `${catKey}_focus_${b.id}`,
                label: b.label,
                sublabel: b.sublabel,
                active:
                  activeTab === 'input' &&
                  inputSubTab === s.id &&
                  curView === 'focus' &&
                  curBucket === b.id,
                onSelect: () => jumpCat('focus', b.id),
              })),
            },
            {
              id: `${catKey}_target`,
              label: 'Target',
              sublabel: 'Select Members & Note',
              icon: <Target className="w-3.5 h-3.5" />,
              active: activeTab === 'input' && inputSubTab === s.id && curView === 'target',
              onSelect: () => jumpCat('target'),
            },
          ],
        };
      });
    }
    if (tab === 'mission') {
      const buckets = [
        ['0w', '0 Worship'], ['1w', '1 Worship'], ['2w', '2 Worship'], ['3w', '3 Worship'],
        ['ss0', 'Sabbath School 0'],
        ['tithe0', 'Tithe 0'], ['visit0', 'Visit 0'],
        ['p0', 'Preaching 0'], ['p1_4', 'Preaching 1~4'],
        ['p5_8', 'Preaching 5~8'], ['p9_12', 'Preaching 9~12'],
        ['p12plus', 'Preaching 12+'],
        ['elohim0', 'Elohim 0%'], ['pacad0', 'P.Acad 0%'],
        ['study0', 'Study 0%'],
      ];
      return buckets.map(([id, label]) => ({
        id,
        label,
        active: activeTab === 'mission' && missionBucket === id,
        onSelect: () => {
          setMissionBucketState(id);
          setRequestedMissionBucket({ id, ts: now });
          setActiveTab('mission');
        },
      }));
    }
    if (tab === 'members') {
      return [
        { id: 'table', label: 'Table View', sublabel: 'Full spreadsheet columns', icon: <Table2 className="w-4 h-4" />, active: activeTab === 'members' && (!requestedMembersView || requestedMembersView.mode === 'table'), onSelect: () => { setActiveTab('members'); setRequestedMembersView({ mode: 'table', ts: now }); } },
        { id: 'grid', label: 'Grid View', sublabel: 'Photo profile cards', icon: <LayoutGrid className="w-4 h-4" />, active: activeTab === 'members' && requestedMembersView?.mode === 'grid', onSelect: () => { setActiveTab('members'); setRequestedMembersView({ mode: 'grid', ts: now }); } },
        { id: 'list', label: 'List View', sublabel: 'Compact quick list', icon: <List className="w-4 h-4" />, active: activeTab === 'members' && requestedMembersView?.mode === 'list', onSelect: () => { setActiveTab('members'); setRequestedMembersView({ mode: 'list', ts: now }); } },
        { id: 'summary', label: 'Summary View', sublabel: 'Counts per Unit', icon: <BarChart3 className="w-4 h-4" />, active: activeTab === 'members' && requestedMembersView?.mode === 'summary', onSelect: () => { setActiveTab('members'); setRequestedMembersView({ mode: 'summary', ts: now }); } },
      ];
    }
    if (tab === 'cultivate') {
      return [
        {
          id: 'personal_recommendation',
          label: 'Personal Recommendation',
          sublabel: 'Apply & recommend positions',
          icon: <Sprout className="w-4 h-4" />,
          active: activeTab === 'cultivate',
          onSelect: () => {
            setActiveTab('cultivate');
          },
        },
      ];
    }
    return [
      { id: 'structure', label: 'Structure', sublabel: 'Main Zions, Ages, Groups, Units', icon: <FolderTree className="w-4 h-4" />, active: activeTab === 'admin' && requestedAdminSubTab?.tab === 'structure', onSelect: () => { setActiveTab('admin'); setRequestedAdminSubTab({ tab: 'structure', ts: now }); } },
      { id: 'leaders', label: 'Leaders & Access', sublabel: 'Appoint, link & input dates', icon: <Users className="w-4 h-4" />, active: activeTab === 'admin' && requestedAdminSubTab?.tab === 'leaders', onSelect: () => { setActiveTab('admin'); setRequestedAdminSubTab({ tab: 'leaders', ts: now }); } },
      { id: 'requests', label: pendingRecs.length > 0 ? `Requests (${pendingRecs.length})` : 'Requests', sublabel: 'Position approval inbox', icon: <ClipboardCheck className="w-4 h-4" />, active: activeTab === 'admin' && requestedAdminSubTab?.tab === 'requests', onSelect: () => { setActiveTab('admin'); setRequestedAdminSubTab({ tab: 'requests', ts: now }); } },
      { id: 'trash', label: 'Trash', sublabel: 'Restore or delete', icon: <Trash2 className="w-4 h-4" />, active: activeTab === 'admin' && requestedAdminSubTab?.tab === 'trash', onSelect: () => { setActiveTab('admin'); setRequestedAdminSubTab({ tab: 'trash', ts: now }); } },
      { id: 'drive', label: 'Drive Storage', sublabel: 'Care (App) connection', icon: <HardDrive className="w-4 h-4" />, active: activeTab === 'admin' && requestedAdminSubTab?.tab === 'drive', onSelect: () => { setActiveTab('admin'); setRequestedAdminSubTab({ tab: 'drive', ts: now }); } },
    ];
  };

  const navItems: {
    id: MainTab;
    label: string;
    icon: React.ReactNode;
    activeColor: string;
  }[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: <LayoutDashboard className="w-4 h-4" />,
      activeColor: 'from-indigo-950 via-purple-900 to-indigo-900 border border-amber-400/70',
    },
    {
      id: 'input',
      label: 'Input',
      icon: <ClipboardCheck className="w-4 h-4" />,
      activeColor: 'from-purple-950 via-indigo-900 to-purple-900 border border-amber-400/70',
    },
    {
      id: 'mission',
      label: 'Mission',
      icon: <Compass className="w-4 h-4" />,
      activeColor: 'from-rose-950 via-purple-900 to-amber-800 border border-amber-400/70',
    },
    {
      id: 'members',
      label: 'Members',
      icon: <Users className="w-4 h-4" />,
      activeColor: 'from-emerald-950 via-teal-900 to-indigo-950 border border-amber-400/70',
    },
    {
      id: 'cultivate',
      label: 'Cultivate',
      icon: <Sprout className="w-4 h-4" />,
      activeColor: 'from-teal-950 via-emerald-900 to-amber-900 border border-amber-400/70',
    },
  ];

  if (isAdmin) {
    navItems.push({
      id: 'admin',
      label: 'Admin',
      icon: <Crown className="w-4 h-4 text-amber-300" />,
      activeColor: 'from-amber-700 via-purple-950 to-indigo-950 border border-amber-300/80',
    });
  }

  const handleJumpToMission = (bucketId: string) => {
    setMissionBucket(bucketId);
    setActiveTab('mission');
  };

  return (
    <div className="min-h-screen pb-24 lg:pb-8">
      {showSplash && <CinematicSplash key={splashKey} onDone={handleSplashDone} />}
      {/* Top Royal Header (scrolls away cleanly so table header owns the top!) */}
      <header className="relative z-30 care-header">
        <div className="w-full px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <img
              src="/care-icon.svg?v=3"
              alt="Care"
              className="w-10 h-10 rounded-2xl shadow-md border-2 border-amber-400/70"
            />
            <div>
              <h1 className="text-xl font-black care-gradient-text leading-none tracking-wider">
                CARE
              </h1>
              <p className="text-[9px] sm:text-[10px] font-bold text-amber-700 leading-tight mt-0.5 max-w-[140px] sm:max-w-none truncate">
                Feed My Lamb &amp; Take Care of My Sheep
              </p>
            </div>
          </div>

          {/* Month Switcher */}
          <div className="flex items-center gap-1 bg-amber-50/70 border border-amber-400/45 rounded-2xl p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
              className="p-1.5 rounded-xl hover:bg-white text-indigo-900 transition-colors cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 sm:px-3 text-xs sm:text-sm font-extrabold text-indigo-950 whitespace-nowrap">
              {formatMonthTitle(monthKey)}
            </span>
            <button
              type="button"
              onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
              className="p-1.5 rounded-xl hover:bg-white text-indigo-900 transition-colors cursor-pointer"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* User Profile, Theme Toggle, Install & Logout */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="w-9 h-9 rounded-xl care-icon-btn flex items-center justify-center cursor-pointer shrink-0"
              aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-300" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            {pwa.canInstall && (
              <button
                type="button"
                onClick={pwa.triggerInstall}
                className="care-btn-primary px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1 cursor-pointer"
                title="Install Care App"
              >
                <Download className="w-3.5 h-3.5 text-amber-300" />
                <span className="hidden xs:inline sm:inline">Install</span>
              </button>
            )}
            <div className="hidden sm:block text-right">
              <p className="text-xs font-extrabold text-indigo-950 leading-tight">
                {careUser.displayName}
              </p>
              <p className="text-[10px] font-bold text-amber-700 uppercase tracking-wider">
                {careUser.role}
              </p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="p-2 rounded-xl care-icon-btn hover:bg-rose-50 hover:text-rose-700 hover:border-rose-400 transition-colors cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Desktop Horizontal Nav Tabs (Every tab opens a clean royal list menu!) */}
        <div className="hidden lg:block care-header-nav">
          <div className="w-full px-6 lg:px-8 py-2 flex items-center gap-2">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              const menuOpen = openDesktopMenu?.tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={(e) => {
                    cancelHoverClose();
                    setOpenDesktopSubMenu(null);
                    hoverOpenedAtRef.current = Date.now();
                    const rect = e.currentTarget.getBoundingClientRect();
                    setOpenDesktopMenu({ tab: item.id, rect });
                  }}
                  onMouseLeave={scheduleHoverClose}
                  onClick={(e) => {
                    cancelHoverClose();
                    setOpenDesktopSubMenu(null);
                    const rect = e.currentTarget.getBoundingClientRect();
                    const justHovered = Date.now() - hoverOpenedAtRef.current < 450;
                    // Never close a menu the user just hovered onto and immediately clicked!
                    setOpenDesktopMenu((prev) =>
                      prev?.tab === item.id && !justHovered ? null : { tab: item.id, rect }
                    );
                  }}
                  className={`px-3 xl:px-4 py-2 rounded-2xl text-xs font-extrabold flex items-center gap-1.5 xl:gap-2 whitespace-nowrap transition-all cursor-pointer ${
                    active || menuOpen
                      ? `bg-gradient-to-r ${item.activeColor} text-amber-50 shadow-md`
                      : 'text-indigo-950 border border-amber-400/50 bg-white/80 hover:border-amber-600'
                  }`}
                >
                  {item.icon}
                  {item.label}
                  {(item.id === 'admin' || item.id === 'cultivate') && pendingRecs.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[9px] font-black leading-none tabular-nums animate-pulse">
                      {pendingRecs.length}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      menuOpen ? 'rotate-180 text-amber-300' : 'opacity-70'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          {/* PC-Only Royal Sub-Header Bar (Shows all sub-items of the active tab directly!) */}
          {(() => {
            const curTab: MainTab = activeTab === 'analytics' ? 'dashboard' : activeTab;
            const subItems = getTabMenuItems(curTab);
            if (!subItems || subItems.length === 0) return null;
            return (
              <div className="w-full px-6 lg:px-8 py-1.5 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-950 border-t border-amber-400/45 flex items-center gap-1.5 overflow-x-auto care-scroll">
                <span className="px-2 py-0.5 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-300 text-[9px] font-black uppercase tracking-wider shrink-0 mr-0.5">
                  {navItems.find((n) => n.id === curTab)?.label || curTab}
                </span>
                {subItems.map((sub) => {
                  const hasKids = Boolean(sub.children && sub.children.length > 0);
                  const isSubOpen =
                    openDesktopSubMenu?.tab === curTab && openDesktopSubMenu?.itemId === sub.id;
                  return (
                    <button
                      key={`sh-${curTab}-${sub.id}`}
                      type="button"
                      onMouseEnter={(e) => {
                        if (!hasKids) return;
                        cancelHoverClose();
                        setOpenDesktopMenu(null);
                        setOpenDesktopSubMenu({
                          tab: curTab,
                          itemId: sub.id,
                          rect: e.currentTarget.getBoundingClientRect(),
                        });
                      }}
                      onMouseLeave={hasKids ? scheduleHoverClose : undefined}
                      onClick={() => {
                        cancelHoverClose();
                        setOpenDesktopSubMenu(null);
                        sub.onSelect();
                      }}
                      title={sub.sublabel || sub.label}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer border ${
                        sub.active
                          ? 'bg-gradient-to-r from-amber-400 to-amber-300 border-amber-200 text-indigo-950 shadow-xs'
                          : isSubOpen
                          ? 'bg-white/20 border-amber-300 text-amber-100'
                          : 'bg-white/8 hover:bg-white/15 border-white/15 hover:border-amber-400/60 text-amber-50'
                      }`}
                    >
                      {sub.icon && (
                        <span className={sub.active ? 'text-indigo-950' : 'text-amber-300'}>
                          {sub.icon}
                        </span>
                      )}
                      <span>{sub.label}</span>
                      {hasKids && (
                        <ChevronDown
                          className={`w-3 h-3 transition-transform ${
                            isSubOpen ? 'rotate-180' : 'opacity-75'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })()}
        </div>
      </header>

      {/* Main Content Container */}
      <main className="w-full px-3 sm:px-6 lg:px-8 pt-2.5 space-y-2.5">
        {/* Scope Drill-Down Tabs (shown on all tracking/dashboard tabs, hidden on Admin tab) */}
        {activeTab !== 'admin' && <ScopeTabsBar scope={scope} onChange={setScope} />}

        <ViewErrorBoundary resetKey={`${activeTab}_${inputSubTab}`}>
        <Suspense fallback={<TabFallback />}>
          {(activeTab === 'dashboard' || activeTab === 'analytics') &&
            (dashboardMode === 'category' || activeTab === 'analytics' ? (
              <AnalyticsView
                scope={scope}
                category={analyticsCategory}
                onCategoryChange={setAnalyticsCategory}
              />
            ) : (
              <DashboardView
                scope={scope}
                onScopeChange={setScope}
                onJumpToMission={handleJumpToMission}
                requestedView={requestedDashView}
              />
            ))}

          {activeTab === 'input' && (
            <div className="space-y-2">
              {inputSubTab === 'attendance' && (
                <AttendanceView scope={scope} requestedSubView={requestedAttView} />
              )}
              {inputSubTab === 'sabbath_school' && (
                <SabbathSchoolView
                  scope={scope}
                  requestedSubView={requestedCatViews.sabbath_school}
                />
              )}
              {inputSubTab === 'tithe' && (
                <TitheView scope={scope} requestedSubView={requestedCatViews.tithe} />
              )}
              {inputSubTab === 'preaching' && (
                <PreachingView scope={scope} requestedSubView={requestedCatViews.preaching} />
              )}
              {inputSubTab === 'elohim' && (
                <AcademyView
                  mode="elohim"
                  scope={scope}
                  requestedSubView={requestedCatViews.elohim}
                />
              )}
              {inputSubTab === 'preaching_academy' && (
                <AcademyView
                  mode="preachingAcademy"
                  scope={scope}
                  requestedSubView={requestedCatViews.preaching_academy}
                />
              )}
              {inputSubTab === 'study' && (
                <StudyView scope={scope} requestedSubView={requestedCatViews.study} />
              )}
              {inputSubTab === 'visit' && (
                <VisitView scope={scope} requestedSubView={requestedCatViews.visit} />
              )}
            </div>
          )}

          {activeTab === 'mission' && (
            <MissionView
              scope={scope}
              initialBucket={missionBucket}
              requestedBucket={requestedMissionBucket}
            />
          )}
          {activeTab === 'members' && (
            <MembersView scope={scope} requestedViewMode={requestedMembersView} />
          )}
          {activeTab === 'cultivate' && <CultivateView scope={scope} />}
          {activeTab === 'admin' && isAdmin && (
            <AdminPanel requestedSubTab={requestedAdminSubTab} />
          )}
          {activeTab === 'admin' && !isAdmin && (
            <DashboardView
              scope={scope}
              onScopeChange={setScope}
              onJumpToMission={handleJumpToMission}
            />
          )}
        </Suspense>
        </ViewErrorBoundary>
      </main>

      {/* Non-Admin Protection Shield + Email Watermark (Admins have full download/access) */}
      <PrivacyShield enabled={Boolean(careUser)} isAdmin={isAdmin} userEmail={careUser.email} />

      {/* Install App Popup */}
      <InstallPopup
        open={pwa.showPopup}
        ios={pwa.ios}
        hasNativePrompt={pwa.hasNativePrompt}
        showManualGuide={pwa.showManualGuide}
        onInstall={pwa.triggerInstall}
        onDismiss={pwa.dismissPopup}
      />

      {/* Desktop Dropdown Menu & Mobile Bottom Sheet for ALL Tabs */}
      {openDesktopMenu && (
        <DesktopTabPopover
          key={openDesktopMenu.tab}
          open={true}
          anchorRect={openDesktopMenu.rect}
          title={navItems.find((n) => n.id === openDesktopMenu.tab)?.label || 'Menu'}
          columns={openDesktopMenu.tab === 'mission' ? 2 : 1}
          items={getTabMenuItems(openDesktopMenu.tab)}
          onMouseEnter={cancelHoverClose}
          onMouseLeave={scheduleHoverClose}
          onClose={() => setOpenDesktopMenu(null)}
        />
      )}

      {/* Desktop Sub-Header Dropdown Popover (for nested pills like Input categories & Dashboard) */}
      {openDesktopSubMenu && (() => {
        const parentItem = getTabMenuItems(openDesktopSubMenu.tab).find(
          (x) => x.id === openDesktopSubMenu.itemId
        );
        if (!parentItem?.children || parentItem.children.length === 0) return null;
        return (
          <DesktopTabPopover
            key={`sub-${openDesktopSubMenu.tab}-${openDesktopSubMenu.itemId}`}
            open={true}
            anchorRect={openDesktopSubMenu.rect}
            title={parentItem.label}
            columns={1}
            items={parentItem.children}
            onMouseEnter={cancelHoverClose}
            onMouseLeave={scheduleHoverClose}
            onClose={() => setOpenDesktopSubMenu(null)}
          />
        );
      })()}

      {/* Global Member Full Profile Modal (triggered by clicking ANY member name site-wide) */}
      {globalProfileMember && (
        <Suspense fallback={null}>
          <MemberProfileModal
            open={true}
            member={globalProfileMember}
            orderNumber={displayOrderById[globalProfileMember.id]}
            isAdmin={isAdmin}
            canManage={isAdmin || Boolean(careUser.canAddMembers)}
            onClose={() => setGlobalProfileMember(null)}
          />
        </Suspense>
      )}

      {openMobileMenu && (
        <MobileTabSheet
          open={true}
          title={navItems.find((n) => n.id === openMobileMenu)?.label || 'Menu'}
          items={getTabMenuItems(openMobileMenu)}
          onClose={() => setOpenMobileMenu(null)}
        />
      )}

      {/* Mobile Bottom Tab Navigation (stays ALWAYS visible above menu sheets!) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-[10130] care-bottom-nav px-1 py-1.5 h-[64px] flex items-center">
        <div className="flex items-center justify-between gap-0.5 w-full overflow-x-auto no-scrollbar">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            const sheetOpen = openMobileMenu === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  setOpenMobileMenu((prev) => (prev === item.id ? null : item.id))
                }
                className={`flex flex-col items-center justify-center flex-1 min-w-[44px] py-1.5 px-0.5 rounded-xl transition-all cursor-pointer ${
                  active || sheetOpen
                    ? `bg-gradient-to-br ${item.activeColor} text-amber-50 shadow-sm`
                    : 'text-indigo-950 hover:bg-amber-50'
                }`}
              >
                {item.icon}
                <span className="text-[8.5px] font-extrabold mt-0.5 leading-tight tracking-tight truncate max-w-full">
                  {item.label}
                  {(item.id === 'admin' || item.id === 'cultivate') && pendingRecs.length > 0
                    ? `(${pendingRecs.length})`
                    : ''}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default App;
