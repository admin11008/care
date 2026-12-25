import React, { useState } from 'react';
import { useCare } from './context/CareContext';
import { AuthScreen } from './components/AuthScreen';
import { AdminPanel } from './components/AdminPanel';
import { AttendanceView } from './components/AttendanceView';
import { DashboardView } from './components/DashboardView';
import { MembersView } from './components/MembersView';
import { MissionView } from './components/MissionView';
import { PreachingView } from './components/PreachingView';
import { INITIAL_SCOPE, ScopeTabsBar, type ScopeSelection } from './components/ScopeTabsBar';
import { TitheView } from './components/TitheView';
import { InstallPopup, usePwaInstall } from './components/InstallPrompt';
import type { InputSubTab, MainTab } from './types/care';
import { formatMonthTitle, shiftMonthKey } from './utils/calendar';
import {
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Coins,
  Compass,
  Crown,
  Download,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Users,
} from 'lucide-react';

export function App() {
  const { careUser, authLoading, monthKey, setMonthKey, logout } = useCare();
  const [activeTab, setActiveTab] = useState<MainTab>('dashboard');
  const [inputSubTab, setInputSubTab] = useState<InputSubTab>('attendance');
  const [scope, setScope] = useState<ScopeSelection>(INITIAL_SCOPE);
  const [missionBucket, setMissionBucket] = useState<string>('0w');
  const pwa = usePwaInstall();

  if (authLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">
        <div className="w-16 h-16 rounded-3xl overflow-hidden shadow-lg animate-bounce">
          <img src="/care-icon.svg" alt="Care" className="w-full h-full" />
        </div>
        <p className="text-sm font-extrabold care-gradient-text">Loading Care...</p>
      </div>
    );
  }

  if (!careUser) {
    return (
      <>
        <AuthScreen onInstallClick={pwa.canInstall ? pwa.triggerInstall : undefined} />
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
            <img src="/care-icon.svg" alt="Care" className="w-full h-full" />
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
      activeColor: 'from-pink-500 to-rose-500',
    },
    {
      id: 'input',
      label: 'Input',
      icon: <ClipboardCheck className="w-4 h-4" />,
      activeColor: 'from-violet-500 to-purple-500',
    },
    {
      id: 'mission',
      label: 'Mission',
      icon: <Compass className="w-4 h-4" />,
      activeColor: 'from-rose-500 to-pink-600',
    },
    {
      id: 'members',
      label: 'Members',
      icon: <Users className="w-4 h-4" />,
      activeColor: 'from-emerald-500 to-teal-500',
    },
  ];

  if (isAdmin) {
    navItems.push({
      id: 'admin',
      label: 'Admin',
      icon: <Crown className="w-4 h-4" />,
      activeColor: 'from-violet-600 to-pink-600',
    });
  }

  const handleJumpToMission = (bucketId: string) => {
    setMissionBucket(bucketId);
    setActiveTab('mission');
  };

  return (
    <div className="min-h-screen pb-24 lg:pb-8">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-purple-100/80">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <img
              src="/care-icon.svg"
              alt="Care"
              className="w-10 h-10 rounded-2xl shadow-sm border border-white"
            />
            <div>
              <h1 className="text-xl font-black care-gradient-text leading-none">Care</h1>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-0.5">
                {isAdmin ? 'Admin' : 'Leader'} Portal
              </p>
            </div>
          </div>

          {/* Month Switcher */}
          <div className="flex items-center gap-1 bg-purple-50/90 border border-purple-100 rounded-2xl p-1">
            <button
              type="button"
              onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
              className="p-1.5 rounded-xl hover:bg-white text-violet-600 transition-colors cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 sm:px-3 text-xs sm:text-sm font-extrabold text-slate-800 whitespace-nowrap">
              {formatMonthTitle(monthKey)}
            </span>
            <button
              type="button"
              onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
              className="p-1.5 rounded-xl hover:bg-white text-violet-600 transition-colors cursor-pointer"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* User Profile, Install & Logout */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {pwa.canInstall && (
              <button
                type="button"
                onClick={pwa.triggerInstall}
                className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-violet-500 text-white text-[11px] font-extrabold flex items-center gap-1 shadow-sm hover:brightness-105 transition-all cursor-pointer"
                title="Install Care App"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden xs:inline sm:inline">Install</span>
              </button>
            )}
            <div className="hidden sm:block text-right">
              <p className="text-xs font-extrabold text-slate-800 leading-tight">
                {careUser.displayName}
              </p>
              <p className="text-[10px] font-bold text-pink-500 uppercase">{careUser.role}</p>
            </div>
            <button
              type="button"
              onClick={logout}
              className="p-2 rounded-xl bg-rose-50 text-rose-500 hover:bg-rose-100 transition-colors cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Desktop Horizontal Nav Tabs */}
        <div className="hidden lg:block border-t border-purple-50 bg-white/60">
          <div className="max-w-7xl mx-auto px-6 py-2 flex items-center gap-2">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`px-4 py-2 rounded-2xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
                    active
                      ? `bg-gradient-to-r ${item.activeColor} text-white shadow-md`
                      : 'text-slate-600 hover:bg-purple-50'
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
      <main className="max-w-7xl mx-auto px-3 sm:px-6 pt-4 space-y-4">
        {/* Scope Drill-Down Tabs (shown on all tracking/dashboard tabs, hidden on Admin tab) */}
        {activeTab !== 'admin' && <ScopeTabsBar scope={scope} onChange={setScope} />}

        {activeTab === 'dashboard' && (
          <DashboardView
            scope={scope}
            onScopeChange={setScope}
            onJumpToMission={handleJumpToMission}
          />
        )}

        {activeTab === 'input' && (
          <div className="space-y-4">
            {/* Input Sub-Tabs: Attendance | Tithe | Preaching */}
            <div className="care-card rounded-2xl p-1.5 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setInputSubTab('attendance')}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  inputSubTab === 'attendance'
                    ? 'bg-gradient-to-r from-violet-500 to-purple-500 text-white shadow-md shadow-violet-200'
                    : 'text-slate-600 hover:bg-purple-50'
                }`}
              >
                <CalendarCheck2 className="w-4 h-4 shrink-0" />
                Attendance
              </button>
              <button
                type="button"
                onClick={() => setInputSubTab('tithe')}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  inputSubTab === 'tithe'
                    ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-md shadow-amber-200'
                    : 'text-slate-600 hover:bg-amber-50'
                }`}
              >
                <Coins className="w-4 h-4 shrink-0" />
                Tithe
              </button>
              <button
                type="button"
                onClick={() => setInputSubTab('preaching')}
                className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  inputSubTab === 'preaching'
                    ? 'bg-gradient-to-r from-sky-500 to-blue-500 text-white shadow-md shadow-sky-200'
                    : 'text-slate-600 hover:bg-sky-50'
                }`}
              >
                <Megaphone className="w-4 h-4 shrink-0" />
                Preaching
              </button>
            </div>

            {inputSubTab === 'attendance' && <AttendanceView scope={scope} />}
            {inputSubTab === 'tithe' && <TitheView scope={scope} />}
            {inputSubTab === 'preaching' && <PreachingView scope={scope} />}
          </div>
        )}

        {activeTab === 'mission' && <MissionView scope={scope} initialBucket={missionBucket} />}
        {activeTab === 'members' && <MembersView scope={scope} />}
        {activeTab === 'admin' && isAdmin && <AdminPanel />}
      </main>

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
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/92 backdrop-blur-xl border-t border-purple-100 px-1.5 py-1.5 shadow-[0_-8px_24px_-6px_rgba(124,58,237,0.12)]">
        <div className="flex items-center justify-around gap-0.5 overflow-x-auto no-scrollbar">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center min-w-[54px] py-1.5 px-2 rounded-2xl transition-all cursor-pointer ${
                  active
                    ? `bg-gradient-to-br ${item.activeColor} text-white shadow-sm`
                    : 'text-slate-500 hover:text-pink-600'
                }`}
              >
                {item.icon}
                <span className="text-[10px] font-extrabold mt-0.5 leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default App;
