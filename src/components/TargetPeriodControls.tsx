import React from 'react';
import type { TargetPeriod } from '../types/care';
import { getMonthWeeks } from '../utils/calendar';
import { Calendar, CalendarDays, CalendarRange, CheckCircle2 } from 'lucide-react';

export const TargetProgressBar: React.FC<{
  achieved: number;
  goal: number;
  pct: number;
  reached: boolean;
  unitLabel: string;
  periodLabel: string;
}> = ({ achieved, goal, pct, reached, unitLabel, periodLabel }) => {
  const barColor = reached
    ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
    : pct >= 50
    ? 'bg-gradient-to-r from-violet-600 to-sky-500'
    : pct > 0
    ? 'bg-gradient-to-r from-amber-500 to-orange-500'
    : 'bg-rose-400';

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-black">
        <span className="text-indigo-950 inline-flex items-center gap-1">
          {reached && <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />}
          Progress:{' '}
          <span className={reached ? 'text-emerald-700' : 'text-violet-700'}>
            {achieved} / {goal} {unitLabel} ({pct}%)
          </span>
        </span>
        <span className="px-1.5 py-0.5 rounded-md bg-purple-100 text-indigo-950 border border-purple-200 text-[9px] font-black">
          {periodLabel}
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
    </div>
  );
};

interface TargetPeriodSelectorProps {
  monthKey: string;
  period: TargetPeriod;
  weekKey: string;
  startDate: string;
  endDate: string;
  disabled?: boolean;
  compact?: boolean;
  onChange: (next: {
    period: TargetPeriod;
    weekKey?: string;
    startDate?: string;
    endDate?: string;
  }) => void;
}

export const TargetPeriodSelector: React.FC<TargetPeriodSelectorProps> = ({
  monthKey,
  period,
  weekKey,
  startDate,
  endDate,
  disabled = false,
  compact = true,
  onChange,
}) => {
  const weeks = getMonthWeeks(monthKey);
  const firstIso = `${monthKey}-01`;
  const curWeek = weekKey || weeks[0]?.weekKey || 'W1';

  const opts: { id: TargetPeriod; label: string; icon: React.ReactNode }[] = [
    { id: 'monthly', label: 'Monthly', icon: <Calendar className="w-3 h-3" /> },
    { id: 'weekly', label: 'Weekly', icon: <CalendarDays className="w-3 h-3" /> },
    { id: 'selected_days', label: 'Selected Days', icon: <CalendarRange className="w-3 h-3" /> },
  ];

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1">
        {opts.map((opt) => (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            onClick={() => {
              if (opt.id === 'weekly') {
                onChange({ period: 'weekly', weekKey: curWeek });
              } else if (opt.id === 'selected_days') {
                onChange({
                  period: 'selected_days',
                  startDate: startDate || firstIso,
                  endDate: endDate || startDate || firstIso,
                });
              } else {
                onChange({ period: 'monthly' });
              }
            }}
            className={`${
              compact ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-[11px]'
            } rounded-lg border font-extrabold inline-flex items-center gap-1 cursor-pointer transition-all disabled:opacity-50 ${
              period === opt.id
                ? 'bg-indigo-950 border-amber-400 text-amber-200 shadow-xs'
                : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
            }`}
          >
            {opt.icon}
            {opt.label}
          </button>
        ))}
      </div>

      {period === 'weekly' && (
        <div className="flex flex-wrap items-center gap-1">
          {weeks.map((w) => (
            <button
              key={w.weekKey}
              type="button"
              disabled={disabled}
              onClick={() => onChange({ period: 'weekly', weekKey: w.weekKey })}
              title={`${w.label}: ${w.rangeLabel}`}
              className={`px-2 py-0.5 rounded-md border text-[10px] font-black cursor-pointer disabled:opacity-50 ${
                curWeek === w.weekKey
                  ? 'bg-amber-400 border-amber-500 text-indigo-950'
                  : 'bg-white border-purple-200 text-slate-600 hover:border-amber-400'
              }`}
            >
              {w.shortLabel}
              {!compact && <span className="ml-1 font-bold opacity-80">{w.rangeLabel}</span>}
            </button>
          ))}
        </div>
      )}

      {period === 'selected_days' && (
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-extrabold text-indigo-950">
          <label className="inline-flex items-center gap-1">
            <span className="text-slate-500 uppercase">From:</span>
            <input
              type="date"
              disabled={disabled}
              value={startDate || ''}
              onChange={(e) => {
                const nextStart = e.target.value;
                const nextEnd = endDate && endDate >= nextStart ? endDate : nextStart;
                onChange({ period: 'selected_days', startDate: nextStart, endDate: nextEnd });
              }}
              className="px-1.5 py-0.5 rounded-md bg-white border border-amber-400 text-[10px] font-bold outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1">
            <span className="text-slate-500 uppercase">To:</span>
            <input
              type="date"
              disabled={disabled}
              min={startDate || undefined}
              value={endDate || ''}
              onChange={(e) => {
                onChange({
                  period: 'selected_days',
                  startDate: startDate || e.target.value,
                  endDate: e.target.value,
                });
              }}
              className="px-1.5 py-0.5 rounded-md bg-white border border-amber-400 text-[10px] font-bold outline-none"
            />
          </label>
        </div>
      )}
    </div>
  );
};

interface TargetSummaryBarProps {
  total: number;
  reached: number;
  avgPct: number;
  counts: { monthly: number; weekly: number; selected_days: number };
  periodFilter: 'all' | TargetPeriod;
  onPeriodFilterChange: (next: 'all' | TargetPeriod) => void;
}

export const TargetSummaryBar: React.FC<TargetSummaryBarProps> = ({
  total,
  reached,
  avgPct,
  counts,
  periodFilter,
  onPeriodFilterChange,
}) => {
  const filters: { id: 'all' | TargetPeriod; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: total },
    { id: 'monthly', label: 'Monthly', count: counts.monthly },
    { id: 'weekly', label: 'Weekly', count: counts.weekly },
    { id: 'selected_days', label: 'Selected Days', count: counts.selected_days },
  ];

  return (
    <div className="space-y-2 pt-2 border-t border-purple-100">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-black">
          <span className="text-indigo-950">
            Overall Target Progress:{' '}
            <span className="text-emerald-700">{reached}</span> / {total} Goal Reached
          </span>
          <span className="text-violet-700 tabular-nums">{avgPct}% Avg Progress</span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-violet-600 via-amber-500 to-emerald-500 transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(0, avgPct))}%` }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => onPeriodFilterChange(f.id)}
            className={`px-2.5 py-1 rounded-xl border text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition-all ${
              periodFilter === f.id
                ? 'bg-gradient-to-r from-indigo-950 to-purple-900 border-amber-400 text-amber-100 shadow-xs'
                : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
            }`}
          >
            <span>{f.label}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[9px] font-black leading-none tabular-nums ${
                periodFilter === f.id ? 'bg-amber-400 text-indigo-950' : 'bg-purple-100 text-violet-800'
              }`}
            >
              {f.count}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};
