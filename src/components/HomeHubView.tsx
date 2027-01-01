import React from 'react';
import type { InputSubTab, MainTab } from '../types/care';
import { formatMonthTitle } from '../utils/calendar';
import {
  BarChart3,
  BookOpen,
  CalendarCheck2,
  Coins,
  Compass,
  Crown,
  GraduationCap,
  HeartHandshake,
  LayoutDashboard,
  Megaphone,
  Sparkles,
  Sprout,
  Users,
  BookMarked,
  ChevronRight,
} from 'lucide-react';

interface HomeHubViewProps {
  userName: string;
  monthKey: string;
  memberCount: number;
  isAdmin: boolean;
  pendingRecsCount: number;
  onOpenInput: (sub: InputSubTab) => void;
  onOpenTab: (tab: MainTab) => void;
  onOpenCategoryCharts: () => void;
}

interface HubTile {
  id: string;
  label: string;
  hint: string;
  icon: React.ReactNode;
  iconBg: string;
  borderCls: string;
  badge?: number;
  onClick: () => void;
}

export const HomeHubView: React.FC<HomeHubViewProps> = ({
  userName,
  monthKey,
  memberCount,
  isAdmin,
  pendingRecsCount,
  onOpenInput,
  onOpenTab,
  onOpenCategoryCharts,
}) => {
  const inputTiles: HubTile[] = [
    {
      id: 'attendance',
      label: 'Attendance',
      hint: 'Tue & Sat worship',
      icon: <CalendarCheck2 className="w-5 h-5 text-white" />,
      iconBg: 'from-pink-500 to-rose-600',
      borderCls: 'border-pink-200 hover:border-pink-500',
      onClick: () => onOpenInput('attendance'),
    },
    {
      id: 'sabbath_school',
      label: 'Sabbath School',
      hint: 'Weekly tick',
      icon: <BookMarked className="w-5 h-5 text-white" />,
      iconBg: 'from-purple-500 to-indigo-600',
      borderCls: 'border-purple-200 hover:border-purple-500',
      onClick: () => onOpenInput('sabbath_school'),
    },
    {
      id: 'tithe',
      label: 'Tithe',
      hint: 'Weekly status',
      icon: <Coins className="w-5 h-5 text-white" />,
      iconBg: 'from-amber-500 to-orange-600',
      borderCls: 'border-amber-200 hover:border-amber-500',
      onClick: () => onOpenInput('tithe'),
    },
    {
      id: 'preaching',
      label: 'Preaching',
      hint: 'Daily M / A / E',
      icon: <Megaphone className="w-5 h-5 text-white" />,
      iconBg: 'from-sky-500 to-blue-600',
      borderCls: 'border-sky-200 hover:border-sky-500',
      onClick: () => onOpenInput('preaching'),
    },
    {
      id: 'elohim',
      label: 'Elohim Academy',
      hint: 'Levels 1–5 & SM',
      icon: <GraduationCap className="w-5 h-5 text-white" />,
      iconBg: 'from-indigo-600 to-purple-700',
      borderCls: 'border-indigo-200 hover:border-indigo-500',
      onClick: () => onOpenInput('elohim'),
    },
    {
      id: 'preaching_academy',
      label: 'Preaching Acad.',
      hint: 'Books 1–8',
      icon: <BookOpen className="w-5 h-5 text-white" />,
      iconBg: 'from-emerald-600 to-teal-700',
      borderCls: 'border-emerald-200 hover:border-emerald-500',
      onClick: () => onOpenInput('preaching_academy'),
    },
    {
      id: 'study',
      label: 'Study',
      hint: 'Date, Preacher & Topic',
      icon: <Sparkles className="w-5 h-5 text-white" />,
      iconBg: 'from-cyan-600 to-teal-700',
      borderCls: 'border-cyan-200 hover:border-cyan-500',
      onClick: () => onOpenInput('study'),
    },
    {
      id: 'visit',
      label: 'Visit',
      hint: 'Visitors, Subject & Notes',
      icon: <HeartHandshake className="w-5 h-5 text-white" />,
      iconBg: 'from-rose-500 to-pink-600',
      borderCls: 'border-rose-200 hover:border-rose-500',
      onClick: () => onOpenInput('visit'),
    },
  ];

  const reportTiles: HubTile[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      hint: 'Full status & KPIs',
      icon: <LayoutDashboard className="w-5 h-5 text-white" />,
      iconBg: 'from-indigo-900 to-purple-800',
      borderCls: 'border-indigo-200 hover:border-amber-500',
      onClick: () => onOpenTab('dashboard'),
    },
    {
      id: 'charts',
      label: 'Category Charts',
      hint: 'Trends & compare',
      icon: <BarChart3 className="w-5 h-5 text-white" />,
      iconBg: 'from-violet-600 to-fuchsia-700',
      borderCls: 'border-violet-200 hover:border-violet-500',
      onClick: onOpenCategoryCharts,
    },
    {
      id: 'mission',
      label: 'Mission Lists',
      hint: '0W, Tithe 0, Visit 0…',
      icon: <Compass className="w-5 h-5 text-white" />,
      iconBg: 'from-amber-600 to-rose-700',
      borderCls: 'border-amber-200 hover:border-amber-500',
      onClick: () => onOpenTab('mission'),
    },
    {
      id: 'members',
      label: 'Members',
      hint: `${memberCount} in current view`,
      icon: <Users className="w-5 h-5 text-white" />,
      iconBg: 'from-emerald-600 to-teal-700',
      borderCls: 'border-emerald-200 hover:border-emerald-500',
      onClick: () => onOpenTab('members'),
    },
  ];

  const manageTiles: HubTile[] = [
    {
      id: 'cultivate',
      label: 'Cultivate',
      hint: 'Position recommendations',
      icon: <Sprout className="w-5 h-5 text-white" />,
      iconBg: 'from-teal-600 to-emerald-700',
      borderCls: 'border-teal-200 hover:border-teal-500',
      badge: pendingRecsCount > 0 ? pendingRecsCount : undefined,
      onClick: () => onOpenTab('cultivate'),
    },
    ...(isAdmin
      ? [
          {
            id: 'admin',
            label: 'Admin',
            hint: 'Structure, Leaders & Drive',
            icon: <Crown className="w-5 h-5 text-amber-200" />,
            iconBg: 'from-amber-700 via-purple-900 to-indigo-950',
            borderCls: 'border-amber-400 hover:border-amber-500',
            badge: pendingRecsCount > 0 ? pendingRecsCount : undefined,
            onClick: () => onOpenTab('admin'),
          },
        ]
      : []),
  ];

  const renderGrid = (tiles: HubTile[], colsCls: string) => (
    <div className={`grid ${colsCls} gap-2 sm:gap-3`}>
      {tiles.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={t.onClick}
          className={`group relative rounded-2xl bg-white border-2 ${t.borderCls} p-3 sm:p-3.5 text-left flex items-center gap-2.5 sm:gap-3 shadow-xs hover:shadow-md active:scale-[0.98] transition-all cursor-pointer`}
        >
          <div
            className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br ${t.iconBg} flex items-center justify-center shadow-sm shrink-0`}
          >
            {t.icon}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs sm:text-sm font-black text-indigo-950 leading-tight truncate">
              {t.label}
            </p>
            <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 leading-tight truncate mt-0.5">
              {t.hint}
            </p>
          </div>
          {t.badge ? (
            <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black tabular-nums shrink-0">
              {t.badge}
            </span>
          ) : (
            <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-amber-600 shrink-0 hidden sm:block" />
          )}
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-4 pb-4">
      {/* Compact Welcome Strip */}
      <div className="rounded-3xl bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-2 border-amber-400/80 px-4 py-3.5 sm:px-6 sm:py-4 text-white flex flex-wrap items-center justify-between gap-2 shadow-md">
        <div className="min-w-0">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
            {formatMonthTitle(monthKey)} · Quick Launchpad
          </p>
          <h2 style={{ color: '#FFFFFF' }} className="text-base sm:text-xl font-black truncate mt-0.5">
            Welcome, {userName}
          </h2>
          <p className="text-[11px] font-semibold text-amber-100/85">
            Tap any card below to open directly — everything is 1 tap away!
          </p>
        </div>
        <div className="px-3 py-1.5 rounded-2xl bg-white/12 border border-amber-300/50 text-center shrink-0">
          <p className="text-lg sm:text-xl font-black text-amber-200 leading-none tabular-nums">
            {memberCount}
          </p>
          <p className="text-[9px] font-extrabold uppercase text-amber-100/85 mt-0.5">
            Members
          </p>
        </div>
      </div>

      {/* Section 1: Daily Input */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-indigo-950">
            1. Daily Input
          </h3>
          <span className="text-[10px] font-bold text-slate-500">
            Enter records
          </span>
        </div>
        {renderGrid(inputTiles, 'grid-cols-2 lg:grid-cols-4')}
      </section>

      {/* Section 2: Reports & Follow-Up */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-indigo-950">
            2. Reports &amp; Follow-Up
          </h3>
          <span className="text-[10px] font-bold text-slate-500">
            View progress
          </span>
        </div>
        {renderGrid(reportTiles, 'grid-cols-2 lg:grid-cols-4')}
      </section>

      {/* Section 3: Manage */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-indigo-950">
            3. Manage
          </h3>
          <span className="text-[10px] font-bold text-slate-500">
            Growth &amp; settings
          </span>
        </div>
        {renderGrid(manageTiles, 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4')}
      </section>

      {/* Simple 3-Step Guide for New Users */}
      <div className="rounded-2xl bg-amber-50/80 border border-amber-300 px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-bold text-amber-950">
        <span className="font-black uppercase text-[10px] text-amber-800">
          Simple Tip:
        </span>
        <span>
          <strong>Input Table</strong> = Enter data
        </span>
        <span>
          <strong>Focus</strong> = Who needs help
        </span>
        <span>
          <strong>Target</strong> = Save plan &amp; notes
        </span>
      </div>
    </div>
  );
};
