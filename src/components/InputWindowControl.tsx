import React, { useEffect, useState } from 'react';
import type { CareUser, InputWindowMode, InputWindowRule } from '../types/care';
import {
  applyInputRuleToAllLeaders,
  saveGlobalInputWindow,
  updateUserAccess,
} from '../services/careService';
import {
  formatInputRuleLabel,
  getCurrentMonthKeyLocal,
  getTodayIsoLocal,
  INPUT_WINDOW_OPTIONS,
} from '../utils/inputWindow';
import { CuteSelect } from './CuteSelect';
import { CalendarClock, Check, Lock, RotateCcw, Users } from 'lucide-react';

interface GlobalInputWindowCardProps {
  globalRule: InputWindowRule;
  leaderUsers: CareUser[];
  adminUid: string;
}

export const GlobalInputWindowCard: React.FC<GlobalInputWindowCardProps> = ({
  globalRule,
  leaderUsers,
  adminUid,
}) => {
  const [mode, setMode] = useState<InputWindowMode>(globalRule.mode || 'this_week');
  const [startDate, setStartDate] = useState(globalRule.startDate || getTodayIsoLocal());
  const [endDate, setEndDate] = useState(globalRule.endDate || getTodayIsoLocal());
  const [monthKey, setMonthKey] = useState(globalRule.monthKey || getCurrentMonthKeyLocal());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setMode(globalRule.mode || 'this_week');
    if (globalRule.startDate) setStartDate(globalRule.startDate);
    if (globalRule.endDate) setEndDate(globalRule.endDate);
    if (globalRule.monthKey) setMonthKey(globalRule.monthKey);
  }, [globalRule.mode, globalRule.startDate, globalRule.endDate, globalRule.monthKey]);

  const customCount = leaderUsers.filter((u) => Boolean(u.inputRule?.mode)).length;

  const buildRule = (): InputWindowRule => {
    const rule: InputWindowRule = { mode };
    if (mode === 'selected_dates') {
      rule.startDate = startDate || getTodayIsoLocal();
      rule.endDate = endDate || getTodayIsoLocal();
    } else if (mode === 'selected_month') {
      rule.monthKey = monthKey || getCurrentMonthKeyLocal();
    }
    return rule;
  };

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((c) => (c === msg ? null : c)), 2800);
  };

  const handleSaveGlobal = async () => {
    setBusy(true);
    try {
      const rule = buildRule();
      await saveGlobalInputWindow(rule, adminUid);
      flash(`Saved default: ${formatInputRuleLabel(rule)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleApplyAll = async () => {
    setBusy(true);
    try {
      const rule = buildRule();
      await applyInputRuleToAllLeaders(
        rule,
        leaderUsers.map((u) => u.uid),
        adminUid
      );
      flash(`Applied "${formatInputRuleLabel(rule)}" to ALL ${leaderUsers.length} leaders!`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="care-card rounded-3xl p-4 sm:p-5 border-2 border-amber-400 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-900 to-purple-800 text-amber-300 flex items-center justify-center shadow-sm shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-indigo-950">
              Input Date Access — All Leaders
            </h3>
            <p className="text-[11px] font-bold text-slate-600 flex items-center gap-1 flex-wrap">
              <Lock className="w-3 h-3 text-rose-600" />
              Tomorrow &amp; future dates are automatically blocked for all Leaders.
              <span className="text-emerald-700 font-extrabold">(Default: This Week)</span>
            </p>
          </div>
        </div>
        <span className="px-3 py-1 rounded-xl bg-amber-100 border border-amber-400 text-amber-950 text-[11px] font-extrabold shrink-0 self-start sm:self-center">
          Active: {formatInputRuleLabel(globalRule)}
        </span>
      </div>

      {/* 7 Quick Option Pills */}
      <div className="flex flex-wrap gap-1.5">
        {INPUT_WINDOW_OPTIONS.map((opt) => {
          const active = mode === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => setMode(opt.value)}
              title={opt.desc}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border-2 transition-all cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-indigo-950 to-purple-900 border-amber-400 text-amber-100 shadow-sm'
                  : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Conditional Date Range / Month Picker */}
      {mode === 'selected_dates' && (
        <div className="flex flex-wrap items-end gap-2.5 pt-1">
          <div>
            <label className="text-[10px] font-extrabold uppercase text-indigo-900">From Date</label>
            <input
              type="date"
              max={getTodayIsoLocal()}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-0.5 block px-3 py-1.5 rounded-xl bg-white border-2 border-purple-200 text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
            />
          </div>
          <div>
            <label className="text-[10px] font-extrabold uppercase text-indigo-900">To Date</label>
            <input
              type="date"
              max={getTodayIsoLocal()}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-0.5 block px-3 py-1.5 rounded-xl bg-white border-2 border-purple-200 text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
            />
          </div>
        </div>
      )}

      {mode === 'selected_month' && (
        <div className="flex flex-wrap items-end gap-2.5 pt-1">
          <div>
            <label className="text-[10px] font-extrabold uppercase text-indigo-900">Select Month</label>
            <input
              type="month"
              max={getCurrentMonthKeyLocal()}
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="mt-0.5 block px-3 py-1.5 rounded-xl bg-white border-2 border-purple-200 text-xs font-bold text-slate-800 outline-none focus:border-amber-500"
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          disabled={busy}
          onClick={handleSaveGlobal}
          className="care-btn-primary px-4 py-2 rounded-xl text-xs font-extrabold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Check className="w-3.5 h-3.5" />
          {busy ? 'Saving...' : 'Save Global Default'}
        </button>

        {leaderUsers.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={handleApplyAll}
            className="px-3.5 py-2 rounded-xl bg-violet-100 hover:bg-violet-200 border border-violet-400 text-violet-900 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Apply this rule to ALL leaders and clear any individual overrides"
          >
            <Users className="w-3.5 h-3.5" />
            Apply to All Leaders {customCount > 0 ? `(Resets ${customCount} custom)` : ''}
          </button>
        )}

        {notice && (
          <span className="px-3 py-1 rounded-xl bg-emerald-100 border border-emerald-500 text-emerald-900 text-[11px] font-extrabold">
            ✓ {notice}
          </span>
        )}
      </div>
    </div>
  );
};

interface LeaderInputWindowRowProps {
  user: CareUser;
  globalRule: InputWindowRule;
}

export const LeaderInputWindowRow: React.FC<LeaderInputWindowRowProps> = ({
  user,
  globalRule,
}) => {
  const currentOverride = user.inputRule;
  const [choice, setChoice] = useState<'global' | InputWindowMode>(
    currentOverride?.mode || 'global'
  );
  const [startDate, setStartDate] = useState(currentOverride?.startDate || getTodayIsoLocal());
  const [endDate, setEndDate] = useState(currentOverride?.endDate || getTodayIsoLocal());
  const [monthKey, setMonthKey] = useState(currentOverride?.monthKey || getCurrentMonthKeyLocal());
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setChoice(currentOverride?.mode || 'global');
    if (currentOverride?.startDate) setStartDate(currentOverride.startDate);
    if (currentOverride?.endDate) setEndDate(currentOverride.endDate);
    if (currentOverride?.monthKey) setMonthKey(currentOverride.monthKey);
  }, [
    currentOverride?.mode,
    currentOverride?.startDate,
    currentOverride?.endDate,
    currentOverride?.monthKey,
  ]);

  const handleSave = async (nextChoice: 'global' | InputWindowMode = choice) => {
    setBusy(true);
    try {
      if (nextChoice === 'global') {
        await updateUserAccess(user.uid, { inputRule: null });
      } else {
        const rule: InputWindowRule = { mode: nextChoice };
        if (nextChoice === 'selected_dates') {
          rule.startDate = startDate || getTodayIsoLocal();
          rule.endDate = endDate || getTodayIsoLocal();
        } else if (nextChoice === 'selected_month') {
          rule.monthKey = monthKey || getCurrentMonthKeyLocal();
        }
        await updateUserAccess(user.uid, { inputRule: rule });
      }
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1800);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-violet-800 inline-flex items-center gap-1">
          <CalendarClock className="w-3.5 h-3.5 text-violet-700" />
          Input Access
        </span>
        <div className="flex items-center gap-1.5">
          {saved && <span className="text-[10px] font-extrabold text-emerald-700">✓ Saved</span>}
          {choice !== 'global' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setChoice('global');
                void handleSave('global');
              }}
              title="Reset to Global Default"
              className="px-1.5 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 text-[9px] font-extrabold inline-flex items-center gap-0.5 cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Default
            </button>
          )}
        </div>
      </div>

      <CuteSelect
        value={choice}
        tone={choice === 'global' ? 'violet' : 'amber'}
        size="xs"
        menuTitle="Leader Input Access"
        menuMinWidth={225}
        className="w-full"
        options={[
          {
            value: 'global',
            label: `Default (${formatInputRuleLabel(globalRule)})`,
            sublabel: 'Follow global rule',
          },
          ...INPUT_WINDOW_OPTIONS.map((o) => ({
            value: o.value,
            label: o.label,
            sublabel: o.desc,
          })),
        ]}
        onChange={(val) => {
          const next = val as 'global' | InputWindowMode;
          setChoice(next);
          if (next !== 'selected_dates' && next !== 'selected_month') {
            void handleSave(next);
          }
        }}
      />

      {choice === 'selected_dates' && (
        <div className="flex flex-wrap items-center gap-1">
          <input
            type="date"
            max={getTodayIsoLocal()}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="flex-1 min-w-[108px] px-1.5 py-1 rounded-lg bg-white border border-purple-300 text-[10px] font-bold outline-none focus:border-amber-500"
          />
          <input
            type="date"
            max={getTodayIsoLocal()}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="flex-1 min-w-[108px] px-1.5 py-1 rounded-lg bg-white border border-purple-300 text-[10px] font-bold outline-none focus:border-amber-500"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSave('selected_dates')}
            className="px-2.5 py-1 rounded-lg bg-indigo-900 text-amber-100 text-[10px] font-extrabold cursor-pointer disabled:opacity-50"
          >
            {busy ? '...' : 'Save'}
          </button>
        </div>
      )}

      {choice === 'selected_month' && (
        <div className="flex items-center gap-1.5">
          <input
            type="month"
            max={getCurrentMonthKeyLocal()}
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="flex-1 px-2 py-1 rounded-lg bg-white border border-purple-300 text-[10px] font-bold outline-none focus:border-amber-500"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => handleSave('selected_month')}
            className="px-2.5 py-1 rounded-lg bg-indigo-900 text-amber-100 text-[10px] font-extrabold cursor-pointer disabled:opacity-50"
          >
            {busy ? '...' : 'Save'}
          </button>
        </div>
      )}
    </div>
  );
};

interface LeaderInputAccessBadgeProps {
  rule: InputWindowRule;
  isAdmin: boolean;
}

export const LeaderInputAccessBadge: React.FC<LeaderInputAccessBadgeProps> = ({
  rule,
  isAdmin,
}) => {
  if (isAdmin) return null;
  return (
    <div className="rounded-2xl bg-amber-50 border border-amber-400 px-3 py-1.5 flex items-center gap-2 text-[11px] font-extrabold text-amber-950">
      <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
      <span>
        Input Allowed: <span className="text-indigo-950">{formatInputRuleLabel(rule)}</span>
        <span className="text-rose-700 ml-1.5">· Tomorrow &amp; future dates locked</span>
      </span>
    </div>
  );
};
