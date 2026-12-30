import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { useCare } from './context/CareContext';
import { AuthScreen } from './components/AuthScreen';
import { CinematicSplash } from './components/CinematicSplash';
import { INITIAL_SCOPE, ScopeTabsBar, type ScopeSelection } from './components/ScopeTabsBar';
import { InstallPopup, usePwaInstall } from './components/InstallPrompt';
import { AutoScrollStrip } from './components/AutoScrollStrip';
import { PrivacyShield } from './components/PrivacyShield';

// Code-split heavy views so initial load is blazing fast!
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const AttendanceView = lazy(() =>
  import('./components/AttendanceView').then((m) => ({ default: m.AttendanceView }))
);
const TitheView = lazy(() =>
  import('./components/TitheView').then((m) => ({ default: m.TitheView }))
);
const PreachingView = lazy(() =>
  import('./components/PreachingView').then((m) => ({ default: m.PreachingView }))
);
const AcademyView = lazy(() =>
  import('./components/AcademyView').then((m) => ({ default: m.AcademyView }))
);
const VisitView = lazy(() =>
  import('./components/VisitView').then((m) => ({ default: m.VisitView }))
);
const MissionView = lazy(() =>
  import('./components/MissionView').then((m) => ({ default: m.MissionView }))
);
const MembersView = lazy(() =>
  import('./components/MembersView').then((m) => ({ default: m.MembersView }))
);
const AdminPanel = lazy(() =>
  import('./components/AdminPanel').then((m) => ({ default: m.AdminPanel }))
);

const TabFallback = () => (
  <div className="care-card rounded-3xl p-8 flex items-center justify-center gap-3 text-xs font-extrabold text-violet-800">
    <span className="w-4 h-4 rounded-full border-2 border-amber-500 border-t-transparent animate-spin" />
    Loading...
  </div>
);
import type { InputSubTab, MainTab } from './types/care';
import { formatMonthTitle, shiftMonthKey } from './utils/calendar';
import {
  BookOpen,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Coins,
  Compass,
  Crown,
  Download,
  GraduationCap,
  Home,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Moon,
  Sun,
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
  const { careUser, authLoading, monthKey, setMonthKey, scopedHierarchy, logout } = useCare();
  const [activeTab, setActiveTabState] = useState<MainTab>(() =>
    readStored<MainTab>(STORAGE_KEYS.tab, 'dashboard')
  );
  const [inputSubTab, setInputSubTabState] = useState<InputSubTab>(() =>
    readStored<InputSubTab>(STORAGE_KEYS.inputSubTab, 'attendance')
  );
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

  // Pending or Inactive user view
  if (careUser.role === 'pending' || careUser.status === 'inactive') {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="max-w-md w-full care-card rounded-3xl p-8 text-center space-y-4 animate-pop">
          <div className="w-16 h-16 rounded-3xl mx-auto overflow-hidden shadow-md border-2 border-white">
            <img src="/care-icon.svg?v=3" alt="Care" className="w-full h-full" />
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-700 text-xs font-extrabold">
            <Clock className="w-3.5 h-3.5" />
            {careUser.status === 'inactive' ? 'Account Inactive' : 'Waiting for Leader Appointment'}
          </div>
          <h2 className="text-xl font-extrabold text-slate-800">
            Welcome, {careUser.displayName}!
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Your account (<span className="font-bold text-slate-700">{careUser.email}</span>) is
            signed in. Only Admin-appointed Leaders can access member records and input attendance.
            Please ask your Admin to appoint you from the <strong>Admin</strong> tab.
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

  const isAdmin = careUser.role === 'admin';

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

        {/* Desktop Horizontal Nav Tabs */}
        <div className="hidden lg:block care-header-nav">
          <div className="w-full px-6 lg:px-8 py-2 flex items-center gap-2">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`px-4 py-2 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
                    active
                      ? `bg-gradient-to-r ${item.activeColor} text-amber-50 shadow-md`
                      : 'text-indigo-950 border border-amber-400/50 bg-white/80 hover:border-amber-600'
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="w-full px-3 sm:px-6 lg:px-8 pt-4 space-y-4">
        {/* Scope Drill-Down Tabs (shown on all tracking/dashboard tabs, hidden on Admin tab) */}
        {activeTab !== 'admin' && <ScopeTabsBar scope={scope} onChange={setScope} />}

        <Suspense fallback={<TabFallback />}>
          {activeTab === 'dashboard' && (
            <DashboardView
              scope={scope}
              onScopeChange={setScope}
              onJumpToMission={handleJumpToMission}
            />
          )}

          {activeTab === 'input' && (
            <div className="space-y-4">
              {/* Input Sub-Tabs: Attendance | Tithe | Preaching | Elohim Academy | Preaching Academy */}
              <AutoScrollStrip className="care-card rounded-2xl p-1.5 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setInputSubTab('attendance')}
                  className={`flex-1 min-w-[105px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border ${
                    inputSubTab === 'attendance'
                      ? 'bg-gradient-to-r from-violet-700 to-purple-800 border-amber-300 text-white shadow-md'
                      : 'bg-white border-purple-200 text-slate-700 hover:bg-purple-50'
                  }`}
                >
                  <CalendarCheck2 className="w-4 h-4 shrink-0" />
                  Attendance
                </button>
                <button
                  type="button"
                  onClick={() => setInputSubTab('tithe')}
                  className={`flex-1 min-w-[85px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border ${
                    inputSubTab === 'tithe'
                      ? 'bg-gradient-to-r from-amber-600 to-orange-600 border-amber-200 text-white shadow-md'
                      : 'bg-white border-amber-200 text-slate-700 hover:bg-amber-50'
                  }`}
                >
                  <Coins className="w-4 h-4 shrink-0" />
                  Tithe
                </button>
                <button
                  type="button"
                  onClick={() => setInputSubTab('preaching')}
                  className={`flex-1 min-w-[100px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border ${
                    inputSubTab === 'preaching'
                      ? 'bg-gradient-to-r from-sky-600 to-blue-700 border-sky-200 text-white shadow-md'
                      : 'bg-white border-sky-200 text-slate-700 hover:bg-sky-50'
                  }`}
                >
                  <Megaphone className="w-4 h-4 shrink-0" />
                  Preaching
                </button>
                <button
                  type="button"
                  onClick={() => setInputSubTab('elohim')}
                  className={`flex-1 min-w-[135px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border ${
                    inputSubTab === 'elohim'
                      ? 'bg-gradient-to-r from-indigo-900 via-purple-800 to-pink-700 border-amber-300 text-white shadow-md'
                      : 'bg-white border-indigo-200 text-slate-700 hover:bg-pink-50'
                  }`}
                >
                  <GraduationCap className="w-4 h-4 shrink-0" />
                  Elohim Academy
                </button>
                <button
                  type="button"
                  onClick={() => setInputSubTab('preaching_academy')}
                  className={`flex-1 min-w-[148px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border ${
                    inputSubTab === 'preaching_academy'
                      ? 'bg-gradient-to-r from-teal-700 via-emerald-700 to-sky-700 border-emerald-200 text-white shadow-md'
                      : 'bg-white border-emerald-200 text-slate-700 hover:bg-emerald-50'
                  }`}
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  Preaching Academy
                </button>
                <button
                  type="button"
                  onClick={() => setInputSubTab('visit')}
                  className={`flex-1 min-w-[92px] py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap border ${
                    inputSubTab === 'visit'
                      ? 'bg-gradient-to-r from-rose-700 via-pink-700 to-purple-800 border-amber-300 text-white shadow-md'
                      : 'bg-white border-rose-200 text-slate-700 hover:bg-rose-50'
                  }`}
                >
                  <Home className="w-4 h-4 shrink-0" />
                  Visit
                </button>
              </AutoScrollStrip>

              {inputSubTab === 'attendance' && <AttendanceView scope={scope} />}
              {inputSubTab === 'tithe' && <TitheView scope={scope} />}
              {inputSubTab === 'preaching' && <PreachingView scope={scope} />}
              {inputSubTab === 'elohim' && <AcademyView mode="elohim" scope={scope} />}
              {inputSubTab === 'preaching_academy' && (
                <AcademyView mode="preachingAcademy" scope={scope} />
              )}
              {inputSubTab === 'visit' && <VisitView scope={scope} />}
            </div>
          )}

          {activeTab === 'mission' && <MissionView scope={scope} initialBucket={missionBucket} />}
          {activeTab === 'members' && <MembersView scope={scope} />}
          {activeTab === 'admin' && isAdmin && <AdminPanel />}
          {activeTab === 'admin' && !isAdmin && (
            <DashboardView
              scope={scope}
              onScopeChange={setScope}
              onJumpToMission={handleJumpToMission}
            />
          )}
        </Suspense>
      </main>

      {/* Non-Admin Protection Shield (Admins have full download/access) */}
      <PrivacyShield enabled={Boolean(careUser)} isAdmin={isAdmin} />

      {/* Install App Popup */}
      <InstallPopup
        open={pwa.showPopup}
        ios={pwa.ios}
        hasNativePrompt={pwa.hasNativePrompt}
        showManualGuide={pwa.showManualGuide}
        onInstall={pwa.triggerInstall}
        onDismiss={pwa.dismissPopup}
      />

      {/* Mobile Bottom Tab Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 care-bottom-nav px-1.5 py-1.5">
        <AutoScrollStrip className="flex items-center justify-around gap-0.5">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center min-w-[56px] py-1.5 px-2 rounded-2xl transition-all cursor-pointer shrink-0 ${
                  active
                    ? `bg-gradient-to-br ${item.activeColor} text-amber-50 shadow-sm`
                    : 'text-indigo-950/65 hover:text-indigo-950'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-extrabold mt-0.5 leading-none">{item.label}</span>
              </button>
            );
          })}
        </AutoScrollStrip>
      </nav>
    </div>
  );
}

export default App;
