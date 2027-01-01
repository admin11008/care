import React, { useMemo, useState } from 'react';
import { useCare } from '../context/CareContext';
import type { InputSubTab, MainTab } from '../types/care';
import {
  computeMemberStats,
  formatMonthTitle,
  getDaysInMonth,
  getMonthWeeks,
} from '../utils/calendar';
import { computeAcademySummary } from '../utils/academies';
import { emitOpenMemberProfile } from '../utils/careEvents';
import { formatLifeNumber } from '../utils/lifeNumber';
import { getMemberHierarchyFields } from '../utils/scope';
import {
  BarChart3,
  BookMarked,
  BookOpen,
  CalendarCheck2,
  ChevronRight,
  Coins,
  Compass,
  Crown,
  GraduationCap,
  HeartHandshake,
  LayoutDashboard,
  Megaphone,
  Search,
  Sparkles,
  Sprout,
  Users,
  X,
  Zap,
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
  onJumpToMission?: (bucketId: string) => void;
}

interface HubTile {
  id: string;
  label: string;
  hint: string;
  statText?: string;
  pct?: number;
  icon: React.ReactNode;
  iconBg: string;
  borderCls: string;
  barCls?: string;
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
  onJumpToMission,
}) => {
  const {
    careUser,
    scopedHierarchy,
    fullHierarchy,
    recordsByMember,
    academiesByMember,
  } = useCare();
  const [quickQuery, setQuickQuery] = useState('');

  const activeMembers = useMemo(
    () => scopedHierarchy.members.filter((m) => !m.deleted),
    [scopedHierarchy.members]
  );

  // Instant live monthly stats computed from already-loaded context (0 extra reads!)
  const live = useMemo(() => {
    const weeks = getMonthWeeks(monthKey);
    const days = getDaysInMonth(monthKey);
    let attAny = 0;
    let attZero = 0;
    let ssAny = 0;
    let titheAny = 0;
    let preachAny = 0;
    let visitAny = 0;
    let elohimAny = 0;
    let pacadAny = 0;

    activeMembers.forEach((m) => {
      const rec = recordsByMember[m.id];
      const st = computeMemberStats(rec, weeks, days);
      if (st.attendanceTotal > 0) attAny += 1;
      else attZero += 1;
      if (weeks.some((w) => Boolean(rec?.sabbathSchool?.[w.weekKey]))) ssAny += 1;
      if (st.tithePaidAny) titheAny += 1;
      if (st.preachingTotalDays > 0) preachAny += 1;
      if (st.visitedAny) visitAny += 1;
      const ac = academiesByMember[m.id];
      if (ac) {
        const sum = computeAcademySummary(ac);
        if (sum.elohimChecks > 0) elohimAny += 1;
        if (sum.preachingChecks > 0) pacadAny += 1;
      }
    });

    const total = activeMembers.length || 1;
    const pct = (n: number) => Math.round((n / total) * 100);
    return {
      total: activeMembers.length,
      attAny,
      attZero,
      attPct: pct(attAny),
      ssAny,
      ssPct: pct(ssAny),
      titheAny,
      tithePct: pct(titheAny),
      preachAny,
      preachPct: pct(preachAny),
      visitAny,
      visitPct: pct(visitAny),
      elohimAny,
      elohimPct: pct(elohimAny),
      pacadAny,
      pacadPct: pct(pacadAny),
    };
  }, [activeMembers, recordsByMember, academiesByMember, monthKey]);

  // Fast instant member search right on Home
  const searchResults = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (!q) return [];
    const out = [];
    for (let i = 0; i < activeMembers.length; i++) {
      const m = activeMembers[i];
      const maskedLife = formatLifeNumber(m.lifeNumber, careUser, m.id).toLowerCase();
      if (
        m.name.toLowerCase().includes(q) ||
        maskedLife.includes(q) ||
        (m.phone || '').toLowerCase().includes(q)
      ) {
        out.push(m);
      }
      if (out.length >= 6) break;
    }
    return out;
  }, [quickQuery, activeMembers, careUser]);

  const inputTiles: HubTile[] = [
    {
      id: 'attendance',
      label: 'Attendance',
      hint: 'Tue & Sat worship',
      statText: `${live.attAny}/${live.total} (${live.attPct}%)`,
      pct: live.attPct,
      icon: <CalendarCheck2 className="w-5 h-5 text-white" />,
      iconBg: 'from-pink-500 to-rose-600',
      borderCls: 'border-pink-200 hover:border-pink-500',
      barCls: 'from-pink-500 to-rose-500',
      onClick: () => onOpenInput('attendance'),
    },
    {
      id: 'sabbath_school',
      label: 'Sabbath School',
      hint: 'Weekly tick',
      statText: `${live.ssAny}/${live.total} (${live.ssPct}%)`,
      pct: live.ssPct,
      icon: <BookMarked className="w-5 h-5 text-white" />,
      iconBg: 'from-purple-500 to-indigo-600',
      borderCls: 'border-purple-200 hover:border-purple-500',
      barCls: 'from-purple-500 to-indigo-500',
      onClick: () => onOpenInput('sabbath_school'),
    },
    {
      id: 'tithe',
      label: 'Tithe',
      hint: 'Weekly status',
      statText: `${live.titheAny}/${live.total} (${live.tithePct}%)`,
      pct: live.tithePct,
      icon: <Coins className="w-5 h-5 text-white" />,
      iconBg: 'from-amber-500 to-orange-600',
      borderCls: 'border-amber-200 hover:border-amber-500',
      barCls: 'from-amber-500 to-orange-500',
      onClick: () => onOpenInput('tithe'),
    },
    {
      id: 'preaching',
      label: 'Preaching',
      hint: 'Daily M / A / E',
      statText: `${live.preachAny}/${live.total} (${live.preachPct}%)`,
      pct: live.preachPct,
      icon: <Megaphone className="w-5 h-5 text-white" />,
      iconBg: 'from-sky-500 to-blue-600',
      borderCls: 'border-sky-200 hover:border-sky-500',
      barCls: 'from-sky-500 to-blue-500',
      onClick: () => onOpenInput('preaching'),
    },
    {
      id: 'elohim',
      label: 'Elohim Academy',
      hint: 'Levels 1–5 & SM',
      statText: `${live.elohimAny}/${live.total} started`,
      pct: live.elohimPct,
      icon: <GraduationCap className="w-5 h-5 text-white" />,
      iconBg: 'from-indigo-600 to-purple-700',
      borderCls: 'border-indigo-200 hover:border-indigo-500',
      barCls: 'from-indigo-600 to-purple-600',
      onClick: () => onOpenInput('elohim'),
    },
    {
      id: 'preaching_academy',
      label: 'Preaching Acad.',
      hint: 'Books 1–8',
      statText: `${live.pacadAny}/${live.total} started`,
      pct: live.pacadPct,
      icon: <BookOpen className="w-5 h-5 text-white" />,
      iconBg: 'from-emerald-600 to-teal-700',
      borderCls: 'border-emerald-200 hover:border-emerald-500',
      barCls: 'from-emerald-500 to-teal-600',
      onClick: () => onOpenInput('preaching_academy'),
    },
    {
      id: 'study',
      label: 'Study',
      hint: 'Date, Preacher & Topic',
      statText: 'All 150+ subjects',
      icon: <Sparkles className="w-5 h-5 text-white" />,
      iconBg: 'from-cyan-600 to-teal-700',
      borderCls: 'border-cyan-200 hover:border-cyan-500',
      onClick: () => onOpenInput('study'),
    },
    {
      id: 'visit',
      label: 'Visit',
      hint: 'Visitors, Subject & Notes',
      statText: `${live.visitAny}/${live.total} (${live.visitPct}%)`,
      pct: live.visitPct,
      icon: <HeartHandshake className="w-5 h-5 text-white" />,
      iconBg: 'from-rose-500 to-pink-600',
      borderCls: 'border-rose-200 hover:border-rose-500',
      barCls: 'from-rose-500 to-pink-500',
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
      hint: `${live.attZero} at 0 Worship`,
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
          className={`group relative rounded-2xl bg-white border-2 ${t.borderCls} p-3 text-left flex flex-col gap-2 shadow-xs hover:shadow-md active:scale-[0.98] transition-all cursor-pointer`}
        >
          <div className="flex items-center gap-2.5 w-full min-w-0">
            <div
              className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br ${t.iconBg} flex items-center justify-center shadow-sm shrink-0`}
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
          </div>

          {t.statText && (
            <div className="w-full space-y-1">
              <div className="flex items-center justify-between text-[10px] font-extrabold text-indigo-900 tabular-nums">
                <span className="truncate">{t.statText}</span>
              </div>
              {typeof t.pct === 'number' && (
                <div className="h-1.5 w-full rounded-full bg-purple-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${t.barCls || 'from-violet-500 to-indigo-500'} transition-all duration-500`}
                    style={{ width: `${Math.min(100, t.pct)}%` }}
                  />
                </div>
              )}
            </div>
          )}
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-3.5 pb-4">
      {/* Compact Welcome + Instant Member Search */}
      <div className="rounded-3xl bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-2 border-amber-400/80 px-4 py-3.5 sm:px-5 sm:py-4 text-white space-y-3 shadow-md">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              {formatMonthTitle(monthKey)} · Easy Home
            </p>
            <h2 style={{ color: '#FFFFFF' }} className="text-base sm:text-xl font-black truncate mt-0.5">
              Welcome, {userName}
            </h2>
          </div>
          <div className="px-3 py-1 rounded-2xl bg-white/12 border border-amber-300/50 text-center shrink-0">
            <p className="text-base sm:text-lg font-black text-amber-200 leading-none tabular-nums">
              {memberCount}
            </p>
            <p className="text-[8.5px] font-extrabold uppercase text-amber-100/85 mt-0.5">
              Members
            </p>
          </div>
        </div>

        {/* Instant Member Search Box (0 menu hunting!) */}
        <div className="relative">
          <Search className="w-4 h-4 text-indigo-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="Find any Member quickly (type name, Life No. or phone)..."
            className="w-full pl-9 pr-9 py-2.5 rounded-2xl bg-white text-indigo-950 text-xs sm:text-sm font-bold placeholder:text-slate-400 outline-none border-2 border-amber-300/70 focus:border-amber-400 shadow-inner"
          />
          {quickQuery && (
            <button
              type="button"
              onClick={() => setQuickQuery('')}
              className="p-1 rounded-lg text-slate-400 hover:text-rose-600 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}

          {quickQuery.trim() && (
            <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 rounded-2xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden divide-y divide-purple-100">
              {searchResults.length === 0 ? (
                <p className="px-4 py-3 text-xs font-bold text-slate-500 text-center">
                  No member found for &ldquo;{quickQuery}&rdquo;
                </p>
              ) : (
                searchResults.map((m) => {
                  const f = getMemberHierarchyFields(m, fullHierarchy);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        emitOpenMemberProfile(m);
                        setQuickQuery('');
                      }}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-amber-50 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-black text-indigo-950 truncate">{m.name}</p>
                        <p className="text-[10px] font-bold text-slate-500 truncate">
                          {f.area} · {f.age} · {f.group} · {f.unit}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900 text-[10px] font-black shrink-0">
                        Open Profile
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* 1-Tap Quick Actions */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() => onOpenInput('attendance')}
            className="px-2.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-indigo-950 text-[11px] font-black inline-flex items-center justify-center gap-1 cursor-pointer shadow-xs"
          >
            <Zap className="w-3.5 h-3.5 shrink-0" />
            Mark Attendance
          </button>
          <button
            type="button"
            onClick={() => onOpenInput('study')}
            className="px-2.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            Add Study
          </button>
          <button
            type="button"
            onClick={() => onOpenInput('visit')}
            className="px-2.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-extrabold inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <HeartHandshake className="w-3.5 h-3.5 text-rose-300 shrink-0" />
            Log Visit
          </button>
          <button
            type="button"
            onClick={() =>
              onJumpToMission ? onJumpToMission('0w') : onOpenTab('mission')
            }
            className="px-2.5 py-2 rounded-xl bg-rose-500/85 hover:bg-rose-500 border border-rose-300/60 text-white text-[11px] font-black inline-flex items-center justify-center gap-1 cursor-pointer tabular-nums"
          >
            <Compass className="w-3.5 h-3.5 shrink-0" />
            0 Worship ({live.attZero})
          </button>
        </div>
      </div>

      {/* Section 1: Daily Input (with LIVE progress!) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-indigo-950">
            1. Daily Input
          </h3>
          <span className="text-[10px] font-bold text-slate-500">
            Live {formatMonthTitle(monthKey)} progress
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
    </div>
  );
};
