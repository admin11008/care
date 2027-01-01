import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useCare } from '../context/CareContext';
import type {
  CareUser,
  CategorySubView,
  CategoryTargetEntry,
  CategoryTargetKey,
  HierarchyState,
  Member,
  TargetPeriod,
  TargetTaskItem,
} from '../types/care';
import {
  AddToTargetModal,
  TargetTasksSection,
} from './StudyAndVisitModals';
import {
  batchAddCategoryTargets,
  removeCategoryTarget,
  saveCategoryTarget,
} from '../services/careService';
import { computeCategoryTargetProgress } from '../utils/targetProgress';
import {
  TargetPeriodSelector,
  TargetProgressBar,
  TargetSummaryBar,
  type TargetFilterValue,
} from './TargetPeriodControls';
import { formatMonthTitle } from '../utils/calendar';
import { getMemberHierarchyFields, memberMatchesSearch } from '../utils/scope';
import { stripPrefixNum } from '../utils/ordering';
import { emitOpenMemberProfile } from '../utils/careEvents';
import { formatLifeNumber } from '../utils/lifeNumber';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Crosshair,
  Phone,
  Plus,
  Save,
  Search,
  Sparkles,
  StickyNote,
  Table2,
  Target,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

export interface CategoryFocusMemberRow {
  member: Member;
  value: number; // weeks (SS/Tithe/Visit), days (Preaching), or % (Academies/Study)
  unityCount?: number; // Visit only
  displayBadge: string; // e.g. "2W", "5d", "42%", "1 Visit"
  lastValue?: number; // Previous month value (for Last-Month strip & trend pills)
  lastDisplay?: string; // e.g. "Last: 1W"
  twoValue?: number; // 2 months ago value
  threeValue?: number; // 3 months ago value
  trendSuffix?: string; // optional override e.g. "W", "d", " logs", "%"
}

const CatTrendPills: React.FC<{
  row: CategoryFocusMemberRow;
  suffix: string;
}> = ({ row, suffix }) => {
  const sfx = row.trendSuffix ?? suffix;
  if (
    row.lastValue === undefined &&
    row.twoValue === undefined &&
    row.threeValue === undefined
  ) {
    return null;
  }
  return (
    <div className="inline-flex items-center gap-1 flex-wrap">
      <span className="px-1.5 py-0.5 rounded bg-violet-100 border border-violet-300 text-violet-900 text-[9px] font-black tabular-nums">
        T:{row.value}
        {sfx}
      </span>
      {row.lastValue !== undefined && (
        <span className="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 text-[9px] font-black tabular-nums">
          L:{row.lastValue}
          {sfx}
        </span>
      )}
      {row.twoValue !== undefined && (
        <span className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 text-[9px] font-black tabular-nums">
          2M:{row.twoValue}
          {sfx}
        </span>
      )}
      {row.threeValue !== undefined && (
        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[9px] font-black tabular-nums">
          3M:{row.threeValue}
          {sfx}
        </span>
      )}
    </div>
  );
};

export interface CategoryFocusBucketDef {
  id: string;
  label: string;
  short: string;
  sublabel: string;
  activeCls: string;
  badgeCls: string;
  borderCls: string;
  match: (row: CategoryFocusMemberRow) => boolean;
}

export interface CategoryFocusConfig {
  title: string;
  focusChip: string;
  autoSubtitle: string;
  goalLabel: string;
  goalOptions: { value: number; label: string }[];
  defaultGoal: number;
  unitSuffix: string;
  focusGradient: string;
  targetGradient: string;
  buckets: CategoryFocusBucketDef[];
  suggestedGoalForBucket: (bucketId: string) => number;
}

export const CATEGORY_FOCUS_CONFIGS: Record<CategoryTargetKey, CategoryFocusConfig> = {
  sabbath_school: {
    title: 'Sabbath School',
    focusChip: 'For 1–4W',
    autoSubtitle: "Auto from this month's Sabbath School attendance",
    goalLabel: 'Goal Weeks',
    goalOptions: [
      { value: 1, label: '1W' },
      { value: 2, label: '2W' },
      { value: 3, label: '3W' },
      { value: 4, label: '4W' },
    ],
    defaultGoal: 4,
    unitSuffix: 'W',
    focusGradient: 'from-purple-700 via-fuchsia-700 to-indigo-800 border-amber-300 text-amber-50',
    targetGradient: 'from-amber-600 to-orange-600 border-amber-200 text-white',
    suggestedGoalForBucket: (id) => (id === '1w' ? 1 : id === '2w' ? 2 : id === '3w' ? 3 : 4),
    buckets: [
      {
        id: '1w',
        label: 'For 1 Week',
        short: 'For 1W',
        sublabel: 'Currently 0 this month',
        activeCls: 'from-rose-600 to-pink-700 border-amber-300 text-white',
        badgeCls: 'bg-rose-100 border-rose-400 text-rose-900',
        borderCls: 'border-l-rose-500',
        match: (r) => r.value === 0,
      },
      {
        id: '2w',
        label: 'For 2 Weeks',
        short: 'For 2W',
        sublabel: 'Currently 1 this month',
        activeCls: 'from-amber-600 to-orange-600 border-amber-200 text-white',
        badgeCls: 'bg-amber-100 border-amber-400 text-amber-900',
        borderCls: 'border-l-amber-500',
        match: (r) => r.value === 1,
      },
      {
        id: '3w',
        label: 'For 3 Weeks',
        short: 'For 3W',
        sublabel: 'Currently 2 this month',
        activeCls: 'from-sky-600 to-blue-700 border-amber-300 text-white',
        badgeCls: 'bg-sky-100 border-sky-400 text-sky-900',
        borderCls: 'border-l-sky-500',
        match: (r) => r.value === 2,
      },
      {
        id: '4w',
        label: 'For 4 Weeks',
        short: 'For 4W',
        sublabel: 'Currently 3 this month',
        activeCls: 'from-emerald-600 to-teal-700 border-amber-300 text-white',
        badgeCls: 'bg-emerald-100 border-emerald-500 text-emerald-900',
        borderCls: 'border-l-emerald-500',
        match: (r) => r.value === 3,
      },
    ],
  },
  tithe: {
    title: 'Tithe',
    focusChip: 'For 1–4W',
    autoSubtitle: "Auto from this month's Tithe weeks",
    goalLabel: 'Goal Weeks',
    goalOptions: [
      { value: 1, label: '1W' },
      { value: 2, label: '2W' },
      { value: 3, label: '3W' },
      { value: 4, label: '4W' },
    ],
    defaultGoal: 4,
    unitSuffix: 'W',
    focusGradient: 'from-amber-600 via-orange-600 to-amber-700 border-amber-200 text-white',
    targetGradient: 'from-indigo-950 via-purple-900 to-amber-800 border-amber-300 text-amber-50',
    suggestedGoalForBucket: (id) => (id === '1w' ? 1 : id === '2w' ? 2 : id === '3w' ? 3 : 4),
    buckets: [
      {
        id: '1w',
        label: 'For 1 Week',
        short: 'For 1W',
        sublabel: 'Currently 0 this month',
        activeCls: 'from-rose-600 to-amber-700 border-amber-300 text-white',
        badgeCls: 'bg-rose-100 border-rose-400 text-rose-900',
        borderCls: 'border-l-rose-500',
        match: (r) => r.value === 0,
      },
      {
        id: '2w',
        label: 'For 2 Weeks',
        short: 'For 2W',
        sublabel: 'Currently 1 this month',
        activeCls: 'from-amber-600 to-yellow-600 border-amber-200 text-white',
        badgeCls: 'bg-amber-100 border-amber-400 text-amber-900',
        borderCls: 'border-l-amber-500',
        match: (r) => r.value === 1,
      },
      {
        id: '3w',
        label: 'For 3 Weeks',
        short: 'For 3W',
        sublabel: 'Currently 2 this month',
        activeCls: 'from-sky-600 to-indigo-700 border-amber-300 text-white',
        badgeCls: 'bg-sky-100 border-sky-400 text-sky-900',
        borderCls: 'border-l-sky-500',
        match: (r) => r.value === 2,
      },
      {
        id: '4w',
        label: 'For 4 Weeks',
        short: 'For 4W',
        sublabel: 'Currently 3 this month',
        activeCls: 'from-emerald-600 to-teal-700 border-amber-300 text-white',
        badgeCls: 'bg-emerald-100 border-emerald-500 text-emerald-900',
        borderCls: 'border-l-emerald-500',
        match: (r) => r.value === 3,
      },
    ],
  },
  preaching: {
    title: 'Preaching',
    focusChip: 'For 1–12+d',
    autoSubtitle: "Auto from this month's Preaching days",
    goalLabel: 'Goal Days',
    goalOptions: [
      { value: 4, label: '4d' },
      { value: 8, label: '8d' },
      { value: 12, label: '12d' },
      { value: 16, label: '16d' },
    ],
    defaultGoal: 8,
    unitSuffix: 'd',
    focusGradient: 'from-sky-600 to-blue-700 border-amber-300 text-white',
    targetGradient: 'from-amber-600 to-orange-600 border-amber-200 text-white',
    suggestedGoalForBucket: (id) =>
      id === '1_4' ? 4 : id === '5_8' ? 8 : id === '9_12' ? 12 : 16,
    buckets: [
      {
        id: '1_4',
        label: 'For 1~4 Days',
        short: 'For 1~4d',
        sublabel: 'Currently 0 days',
        activeCls: 'from-rose-600 to-pink-700 border-amber-300 text-white',
        badgeCls: 'bg-rose-100 border-rose-400 text-rose-900',
        borderCls: 'border-l-rose-500',
        match: (r) => r.value === 0,
      },
      {
        id: '5_8',
        label: 'For 5~8 Days',
        short: 'For 5~8d',
        sublabel: 'Currently 1~4 days',
        activeCls: 'from-amber-600 to-orange-600 border-amber-200 text-white',
        badgeCls: 'bg-amber-100 border-amber-400 text-amber-900',
        borderCls: 'border-l-amber-500',
        match: (r) => r.value >= 1 && r.value <= 4,
      },
      {
        id: '9_12',
        label: 'For 9~12 Days',
        short: 'For 9~12d',
        sublabel: 'Currently 5~8 days',
        activeCls: 'from-sky-600 to-blue-700 border-amber-300 text-white',
        badgeCls: 'bg-sky-100 border-sky-400 text-sky-900',
        borderCls: 'border-l-sky-500',
        match: (r) => r.value >= 5 && r.value <= 8,
      },
      {
        id: '12p',
        label: 'For 12+ Days',
        short: 'For 12+d',
        sublabel: 'Currently 9~12 days',
        activeCls: 'from-emerald-600 to-teal-700 border-amber-300 text-white',
        badgeCls: 'bg-emerald-100 border-emerald-500 text-emerald-900',
        borderCls: 'border-l-emerald-500',
        match: (r) => r.value >= 9 && r.value <= 12,
      },
    ],
  },
  elohim: {
    title: 'Elohim Academy',
    focusChip: 'For 25–100%',
    autoSubtitle: 'Auto from live Elohim Academy progress',
    goalLabel: 'Goal %',
    goalOptions: [
      { value: 25, label: '25%' },
      { value: 50, label: '50%' },
      { value: 75, label: '75%' },
      { value: 100, label: '100%' },
    ],
    defaultGoal: 100,
    unitSuffix: '%',
    focusGradient: 'from-indigo-900 via-purple-800 to-pink-700 border-amber-300 text-white',
    targetGradient: 'from-amber-600 to-orange-600 border-amber-200 text-white',
    suggestedGoalForBucket: (id) =>
      id === 'p25' ? 25 : id === 'p50' ? 50 : id === 'p75' ? 75 : 100,
    buckets: [
      {
        id: 'p25',
        label: 'For 25%',
        short: 'For 25%',
        sublabel: 'Currently 0% (Not started)',
        activeCls: 'from-rose-600 to-pink-700 border-amber-300 text-white',
        badgeCls: 'bg-rose-100 border-rose-400 text-rose-900',
        borderCls: 'border-l-rose-500',
        match: (r) => r.value === 0,
      },
      {
        id: 'p50',
        label: 'For 50%',
        short: 'For 50%',
        sublabel: 'Currently 1% – 49%',
        activeCls: 'from-amber-600 to-orange-600 border-amber-200 text-white',
        badgeCls: 'bg-amber-100 border-amber-400 text-amber-900',
        borderCls: 'border-l-amber-500',
        match: (r) => r.value >= 1 && r.value <= 49,
      },
      {
        id: 'p75',
        label: 'For 75%',
        short: 'For 75%',
        sublabel: 'Currently 50% – 74%',
        activeCls: 'from-sky-600 to-indigo-700 border-amber-300 text-white',
        badgeCls: 'bg-sky-100 border-sky-400 text-sky-900',
        borderCls: 'border-l-sky-500',
        match: (r) => r.value >= 50 && r.value <= 74,
      },
      {
        id: 'p100',
        label: 'For 100%',
        short: 'For 100%',
        sublabel: 'Currently 75% – 99%',
        activeCls: 'from-emerald-600 to-teal-700 border-amber-300 text-white',
        badgeCls: 'bg-emerald-100 border-emerald-500 text-emerald-900',
        borderCls: 'border-l-emerald-500',
        match: (r) => r.value >= 75 && r.value <= 99,
      },
    ],
  },
  preaching_academy: {
    title: 'Preaching Academy',
    focusChip: 'For 25–100%',
    autoSubtitle: 'Auto from live Preaching Academy progress',
    goalLabel: 'Goal %',
    goalOptions: [
      { value: 25, label: '25%' },
      { value: 50, label: '50%' },
      { value: 75, label: '75%' },
      { value: 100, label: '100%' },
    ],
    defaultGoal: 100,
    unitSuffix: '%',
    focusGradient: 'from-teal-700 via-emerald-700 to-sky-700 border-amber-300 text-white',
    targetGradient: 'from-amber-600 to-orange-600 border-amber-200 text-white',
    suggestedGoalForBucket: (id) =>
      id === 'p25' ? 25 : id === 'p50' ? 50 : id === 'p75' ? 75 : 100,
    buckets: [
      {
        id: 'p25',
        label: 'For 25%',
        short: 'For 25%',
        sublabel: 'Currently 0% (Not started)',
        activeCls: 'from-rose-600 to-pink-700 border-amber-300 text-white',
        badgeCls: 'bg-rose-100 border-rose-400 text-rose-900',
        borderCls: 'border-l-rose-500',
        match: (r) => r.value === 0,
      },
      {
        id: 'p50',
        label: 'For 50%',
        short: 'For 50%',
        sublabel: 'Currently 1% – 49%',
        activeCls: 'from-amber-600 to-orange-600 border-amber-200 text-white',
        badgeCls: 'bg-amber-100 border-amber-400 text-amber-900',
        borderCls: 'border-l-amber-500',
        match: (r) => r.value >= 1 && r.value <= 49,
      },
      {
        id: 'p75',
        label: 'For 75%',
        short: 'For 75%',
        sublabel: 'Currently 50% – 74%',
        activeCls: 'from-sky-600 to-indigo-700 border-amber-300 text-white',
        badgeCls: 'bg-sky-100 border-sky-400 text-sky-900',
        borderCls: 'border-l-sky-500',
        match: (r) => r.value >= 50 && r.value <= 74,
      },
      {
        id: 'p100',
        label: 'For 100%',
        short: 'For 100%',
        sublabel: 'Currently 75% – 99%',
        activeCls: 'from-emerald-600 to-teal-700 border-amber-300 text-white',
        badgeCls: 'bg-emerald-100 border-emerald-500 text-emerald-900',
        borderCls: 'border-l-emerald-500',
        match: (r) => r.value >= 75 && r.value <= 99,
      },
    ],
  },
  study: {
    title: 'Study',
    focusChip: 'For 25–100%',
    autoSubtitle: 'Auto from live Study progress (All Categories & Subjects)',
    goalLabel: 'Goal %',
    goalOptions: [
      { value: 25, label: '25%' },
      { value: 50, label: '50%' },
      { value: 75, label: '75%' },
      { value: 100, label: '100%' },
    ],
    defaultGoal: 100,
    unitSuffix: '%',
    focusGradient: 'from-indigo-950 via-purple-800 to-teal-700 border-amber-300 text-white',
    targetGradient: 'from-amber-600 to-orange-600 border-amber-200 text-white',
    suggestedGoalForBucket: (id) =>
      id === 'p25' ? 25 : id === 'p50' ? 50 : id === 'p75' ? 75 : 100,
    buckets: [
      {
        id: 'p25',
        label: 'For 25%',
        short: 'For 25%',
        sublabel: 'Currently 0% (Not started)',
        activeCls: 'from-rose-600 to-pink-700 border-amber-300 text-white',
        badgeCls: 'bg-rose-100 border-rose-400 text-rose-900',
        borderCls: 'border-l-rose-500',
        match: (r) => r.value === 0,
      },
      {
        id: 'p50',
        label: 'For 50%',
        short: 'For 50%',
        sublabel: 'Currently 1% – 49%',
        activeCls: 'from-amber-600 to-orange-600 border-amber-200 text-white',
        badgeCls: 'bg-amber-100 border-amber-400 text-amber-900',
        borderCls: 'border-l-amber-500',
        match: (r) => r.value >= 1 && r.value <= 49,
      },
      {
        id: 'p75',
        label: 'For 75%',
        short: 'For 75%',
        sublabel: 'Currently 50% – 74%',
        activeCls: 'from-sky-600 to-indigo-700 border-amber-300 text-white',
        badgeCls: 'bg-sky-100 border-sky-400 text-sky-900',
        borderCls: 'border-l-sky-500',
        match: (r) => r.value >= 50 && r.value <= 74,
      },
      {
        id: 'p100',
        label: 'For 100%',
        short: 'For 100%',
        sublabel: 'Currently 75% – 99%',
        activeCls: 'from-emerald-600 to-teal-700 border-amber-300 text-white',
        badgeCls: 'bg-emerald-100 border-emerald-500 text-emerald-900',
        borderCls: 'border-l-emerald-500',
        match: (r) => r.value >= 75 && r.value <= 99,
      },
    ],
  },
  visit: {
    title: 'Visit',
    focusChip: 'For 1–4W',
    autoSubtitle: "Auto from this month's Visits & Unity Visit",
    goalLabel: 'Goal Weeks',
    goalOptions: [
      { value: 1, label: '1W' },
      { value: 2, label: '2W' },
      { value: 3, label: '3W' },
      { value: 4, label: '4W' },
    ],
    defaultGoal: 2,
    unitSuffix: 'W',
    focusGradient: 'from-rose-700 via-pink-700 to-purple-800 border-amber-300 text-white',
    targetGradient: 'from-amber-600 to-orange-600 border-amber-200 text-white',
    suggestedGoalForBucket: (id) =>
      id === 'v1' ? 1 : id === 'v2' ? 2 : id === 'v3' ? 3 : id === 'v4' ? 4 : 2,
    buckets: [
      {
        id: 'v1',
        label: 'For 1 Visit',
        short: 'For 1W',
        sublabel: 'Currently 0 this month',
        activeCls: 'from-rose-600 to-pink-700 border-amber-300 text-white',
        badgeCls: 'bg-rose-100 border-rose-400 text-rose-900',
        borderCls: 'border-l-rose-500',
        match: (r) => r.value === 0,
      },
      {
        id: 'v2',
        label: 'For 2 Visits',
        short: 'For 2W',
        sublabel: 'Currently 1 this month',
        activeCls: 'from-amber-600 to-orange-600 border-amber-200 text-white',
        badgeCls: 'bg-amber-100 border-amber-400 text-amber-900',
        borderCls: 'border-l-amber-500',
        match: (r) => r.value === 1,
      },
      {
        id: 'v3',
        label: 'For 3 Visits',
        short: 'For 3W',
        sublabel: 'Currently 2 this month',
        activeCls: 'from-sky-600 to-indigo-700 border-amber-300 text-white',
        badgeCls: 'bg-sky-100 border-sky-400 text-sky-900',
        borderCls: 'border-l-sky-500',
        match: (r) => r.value === 2,
      },
      {
        id: 'v4',
        label: 'For 4 Visits',
        short: 'For 4W',
        sublabel: 'Currently 3 this month',
        activeCls: 'from-emerald-600 to-teal-700 border-amber-300 text-white',
        badgeCls: 'bg-emerald-100 border-emerald-500 text-emerald-900',
        borderCls: 'border-l-emerald-500',
        match: (r) => r.value === 3,
      },
      {
        id: 'unity',
        label: 'For Unity Visit',
        short: 'For Unity',
        sublabel: 'No Unity Visit yet',
        activeCls: 'from-violet-600 to-purple-800 border-amber-300 text-white',
        badgeCls: 'bg-violet-100 border-violet-400 text-violet-900',
        borderCls: 'border-l-violet-500',
        match: (r) => (r.unityCount || 0) === 0,
      },
    ],
  },
};

function pct(part: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((part / total) * 100);
}

/** Real-time listener for a category's monthly targets (`categoryTargets` collection). */
export function useCategoryTargets(
  category: CategoryTargetKey,
  monthKey: string,
  careUser: CareUser | null
): Record<string, CategoryTargetEntry> {
  const [targets, setTargets] = useState<Record<string, CategoryTargetEntry>>({});

  useEffect(() => {
    if (!careUser || careUser.status === 'inactive') {
      return;
    }
    const q = query(
      collection(db, 'categoryTargets'),
      where('category', '==', category),
      where('monthKey', '==', monthKey)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const map: Record<string, CategoryTargetEntry> = {};
        snap.docs.forEach((d) => {
          const data = d.data() as CategoryTargetEntry;
          if (data?.memberId) map[data.memberId] = { ...data, id: d.id };
        });
        setTargets(map);
      },
      () => setTargets({})
    );
    return () => unsub();
  }, [category, monthKey, careUser]);

  return careUser && careUser.status !== 'inactive' ? targets : {};
}

interface CategoryModeBarProps {
  category: CategoryTargetKey;
  subView: CategorySubView;
  onSubViewChange: (next: CategorySubView) => void;
  focusBucket: string;
  onFocusBucketChange: (next: string) => void;
  targetCount: number;
}

export const CategoryModeBar: React.FC<CategoryModeBarProps> = ({
  category,
  subView,
  onSubViewChange,
  focusBucket,
  onFocusBucketChange,
  targetCount,
}) => {
  const cfg = CATEGORY_FOCUS_CONFIGS[category];
  return (
    <div className="care-card rounded-2xl p-1.5 space-y-1.5">
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => onSubViewChange('input')}
          className={`px-2 py-2 sm:px-3 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-w-0 ${
            subView === 'input'
              ? 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-50 border-amber-400 shadow-xs'
              : 'bg-white text-indigo-950 border-purple-200 hover:border-amber-400'
          }`}
        >
          <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-black truncate">
            <Table2 className="w-3.5 h-3.5 shrink-0" />
            <span>Input Table</span>
          </span>
          <span
            className={`text-[9px] font-bold leading-none ${
              subView === 'input' ? 'text-amber-200/90' : 'text-slate-500'
            }`}
          >
            Enter data
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSubViewChange('focus')}
          className={`px-2 py-2 sm:px-3 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-w-0 ${
            subView === 'focus'
              ? `bg-gradient-to-r ${cfg.focusGradient} shadow-xs`
              : 'bg-white text-indigo-950 border-purple-200 hover:border-violet-400'
          }`}
        >
          <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-black truncate">
            <Crosshair className="w-3.5 h-3.5 shrink-0" />
            <span>Focus</span>
            <span className="hidden sm:inline px-1.5 py-0.5 rounded-full bg-amber-300/90 text-indigo-950 text-[9px] font-black leading-none">
              {cfg.focusChip}
            </span>
          </span>
          <span
            className={`text-[9px] font-bold leading-none ${
              subView === 'focus' ? 'text-amber-200/90' : 'text-slate-500'
            }`}
          >
            Auto list
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSubViewChange('target')}
          className={`px-2 py-2 sm:px-3 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 min-w-0 ${
            subView === 'target'
              ? `bg-gradient-to-r ${cfg.targetGradient} shadow-xs`
              : 'bg-white text-indigo-950 border-purple-200 hover:border-amber-400'
          }`}
        >
          <span className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-black truncate">
            <Target className="w-3.5 h-3.5 shrink-0" />
            <span>Target</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[9px] font-black leading-none tabular-nums ${
                subView === 'target'
                  ? 'bg-white/25 text-white'
                  : 'bg-amber-100 text-amber-900 border border-amber-400'
              }`}
            >
              {targetCount}
            </span>
          </span>
          <span
            className={`text-[9px] font-bold leading-none ${
              subView === 'target' ? 'text-amber-100/95' : 'text-slate-500'
            }`}
          >
            Plan &amp; notes
          </span>
        </button>
      </div>

      {subView === 'focus' && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-purple-100">
          <span className="text-[9px] font-black uppercase text-slate-400 shrink-0 px-1">
            Filter:
          </span>
          {cfg.buckets.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => onFocusBucketChange(b.id)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black border whitespace-nowrap shrink-0 cursor-pointer ${
                focusBucket === b.id
                  ? 'bg-indigo-950 border-amber-400 text-amber-200'
                  : 'bg-purple-50 border-purple-200 text-indigo-950 hover:border-amber-400'
              }`}
            >
              {b.short}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

interface CategoryFocusPanelProps {
  category: CategoryTargetKey;
  monthKey: string;
  rows: CategoryFocusMemberRow[];
  fullHierarchy: HierarchyState;
  careUser: CareUser | null;
  targetsByMember: Record<string, CategoryTargetEntry>;
  bucket: string;
  onBucketChange: (next: string) => void;
  onOpenTargetView: () => void;
}

export const CategoryFocusPanel: React.FC<CategoryFocusPanelProps> = ({
  category,
  monthKey,
  rows,
  fullHierarchy,
  careUser,
  targetsByMember,
  bucket,
  onBucketChange,
  onOpenTargetView,
}) => {
  const cfg = CATEGORY_FOCUS_CONFIGS[category];
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [addPopup, setAddPopup] = useState<{
    mode: 'single' | 'bulk';
    member?: Member;
    defaultGoal: number;
    title: string;
  } | null>(null);

  const showNotice = (msg: string) => {
    setNoticeMsg(msg);
    window.setTimeout(() => setNoticeMsg((c) => (c === msg ? null : c)), 2500);
  };

  const bucketCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    cfg.buckets.forEach((b) => {
      counts[b.id] = 0;
    });
    rows.forEach((r) => {
      cfg.buckets.forEach((b) => {
        if (b.match(r)) counts[b.id] += 1;
      });
    });
    return counts;
  }, [cfg.buckets, rows]);

  const activeMeta = cfg.buckets.find((b) => b.id === bucket) || cfg.buckets[0];

  const filteredMembers = useMemo(() => {
    let list = rows.filter((r) => activeMeta.match(r));
    if (search.trim()) {
      list = list.filter((r) => memberMatchesSearch(r.member, search, fullHierarchy));
    }
    return list;
  }, [rows, activeMeta, search, fullHierarchy]);

  const handleToggleTarget = async (row: CategoryFocusMemberRow) => {
    if (!careUser) return;
    setErrorMsg(null);
    const existing = targetsByMember[row.member.id];
    if (existing) {
      setBusyId(row.member.id);
      try {
        await removeCategoryTarget(category, monthKey, row.member.id);
        showNotice(`Removed ${row.member.name} from Target`);
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Could not update Target list. Please check connection & Firestore rules.'
        );
      } finally {
        setBusyId(null);
      }
      return;
    }
    setAddPopup({
      mode: 'single',
      member: row.member,
      defaultGoal: cfg.suggestedGoalForBucket(activeMeta.id),
      title: `Add ${row.member.name} to ${cfg.title} Target`,
    });
  };

  const handleAddAllVisible = async () => {
    if (!careUser || filteredMembers.length === 0) return;
    const toAdd = filteredMembers.filter((r) => !targetsByMember[r.member.id]);
    if (toAdd.length === 0) {
      showNotice('All visible members are already in Target');
      return;
    }
    setAddPopup({
      mode: 'bulk',
      defaultGoal: cfg.suggestedGoalForBucket(activeMeta.id),
      title: `Add ${toAdd.length} Member(s) to ${cfg.title} Target`,
    });
  };

  const handleConfirmAddPopup = async (payload: {
    period: TargetPeriod;
    weekKey: string;
    startDate: string;
    endDate: string;
    goal: number;
    note: string;
  }) => {
    if (!careUser || !addPopup) return;
    setErrorMsg(null);
    const periodSpec = {
      period: payload.period,
      weekKey: payload.weekKey,
      startDate: payload.startDate,
      endDate: payload.endDate,
    };
    if (addPopup.mode === 'single' && addPopup.member) {
      setBusyId(addPopup.member.id);
      try {
        await saveCategoryTarget(
          category,
          monthKey,
          addPopup.member,
          { note: payload.note, goalValue: payload.goal, ...periodSpec },
          careUser,
          true
        );
        showNotice(`Added ${addPopup.member.name} to Target`);
        setAddPopup(null);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to add member to Target.');
      } finally {
        setBusyId(null);
      }
    } else {
      const toAdd = filteredMembers.filter((r) => !targetsByMember[r.member.id]);
      if (toAdd.length === 0) {
        setAddPopup(null);
        return;
      }
      setBulkBusy(true);
      try {
        const existingIds = new Set(Object.values(targetsByMember).map((t) => t.id));
        await batchAddCategoryTargets(
          category,
          monthKey,
          toAdd.map((r) => r.member),
          payload.note,
          payload.goal,
          careUser,
          existingIds,
          periodSpec
        );
        showNotice(`Added ${toAdd.length} member(s) to Target`);
        setAddPopup(null);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to add members to Target.');
      } finally {
        setBulkBusy(false);
      }
    }
  };

  const scopedTargetCount = useMemo(
    () => rows.reduce((sum, r) => sum + (targetsByMember[r.member.id] ? 1 : 0), 0),
    [rows, targetsByMember]
  );

  return (
    <div className="space-y-3">
      <div className="care-card rounded-3xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-700 via-purple-800 to-amber-600 border border-amber-300 text-white flex items-center justify-center shadow-sm shrink-0">
              <Crosshair className="w-5 h-5 text-amber-200" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-indigo-950 flex items-center gap-1.5 flex-wrap">
                {cfg.title} Focus · {formatMonthTitle(monthKey)}
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 border border-emerald-400 text-emerald-900 text-[9px] font-black uppercase">
                  Auto
                </span>
              </h3>
              <p className="text-[11px] font-bold text-slate-600">
                {cfg.autoSubtitle} ({rows.length} members)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenTargetView}
            className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-500 text-amber-950 text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Target className="w-3.5 h-3.5 text-amber-700" />
            Target List ({scopedTargetCount})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {cfg.buckets.map((b) => {
            const count = bucketCounts[b.id] || 0;
            const isActive = activeMeta.id === b.id;
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onBucketChange(b.id)}
                className={`px-2.5 py-1.5 rounded-xl border text-left transition-all cursor-pointer inline-flex items-center gap-2 ${
                  isActive
                    ? `bg-gradient-to-r ${b.activeCls} shadow-sm scale-[1.02]`
                    : `bg-white hover:bg-amber-50/70 border-purple-200 border-l-[3px] ${b.borderCls}`
                }`}
              >
                <div className="leading-tight">
                  <div
                    className={`text-[10px] font-black whitespace-nowrap ${
                      isActive ? 'text-amber-50' : 'text-indigo-950'
                    }`}
                  >
                    {b.label}
                  </div>
                  <div
                    className={`text-[9px] font-bold whitespace-nowrap ${
                      isActive ? 'text-white/80' : 'text-slate-400'
                    }`}
                  >
                    {pct(count, rows.length)}% · {b.sublabel}
                  </div>
                </div>
                <span
                  className={`px-1.5 py-0.5 rounded-lg text-xs font-black tabular-nums ${
                    isActive ? 'bg-white/25 text-white' : 'bg-purple-100 text-indigo-950'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl bg-rose-50 border border-rose-400 px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {noticeMsg && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-400 px-3.5 py-2 text-xs font-extrabold text-emerald-900 flex items-center gap-2 animate-pop">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          {noticeMsg}
        </div>
      )}

      <div className="care-card rounded-3xl overflow-hidden">
        <div className="px-3.5 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span style={{ color: '#FFFFFF' }} className="text-xs sm:text-sm font-black">
              {activeMeta.label} Members ({filteredMembers.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name / Life No..."
                className="w-44 sm:w-52 pl-8 pr-2.5 py-1.5 rounded-xl bg-white text-xs font-bold text-slate-800 outline-none border border-amber-300"
              />
            </div>
            {filteredMembers.length > 0 && (
              <button
                type="button"
                disabled={bulkBusy}
                onClick={handleAddAllVisible}
                className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-indigo-950 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {bulkBusy ? 'Adding...' : 'Add All to Target'}
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-purple-100 max-h-[60vh] overflow-y-auto care-scroll">
          {filteredMembers.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm font-extrabold text-slate-600">
                No members currently in {activeMeta.label}.
              </p>
              <p className="text-[11px] font-semibold text-slate-400">{cfg.autoSubtitle}.</p>
            </div>
          ) : (
            filteredMembers.map((row, idx) => {
              const { member } = row;
              const f = getMemberHierarchyFields(member, fullHierarchy);
              const inTarget = Boolean(targetsByMember[member.id]);
              const isBusy = busyId === member.id;
              return (
                <div
                  key={member.id}
                  className={`px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 hover:bg-amber-50/50 transition-colors ${
                    inTarget ? 'bg-amber-50/40' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="min-w-[26px] h-6 px-1 rounded-lg bg-purple-100 text-indigo-950 text-[11px] font-black tabular-nums flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => emitOpenMemberProfile(member)}
                        className="font-extrabold text-xs sm:text-sm text-indigo-950 hover:text-violet-700 hover:underline truncate block text-left cursor-pointer"
                      >
                        {member.name}
                      </button>
                      <p className="text-[10px] font-bold text-slate-500 truncate">
                        {f.area} · {f.age} · G{stripPrefixNum(f.group)} · U{stripPrefixNum(f.unit)}
                        {member.lifeNumber ? ` · ${formatLifeNumber(member.lifeNumber, careUser, member.id)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0 justify-end">
                    <span
                      className={`px-2 py-1 rounded-lg border text-[11px] font-black tabular-nums ${activeMeta.badgeCls}`}
                    >
                      {row.displayBadge}
                    </span>
                    {row.lastValue !== undefined ||
                    row.twoValue !== undefined ||
                    row.threeValue !== undefined ? (
                      <CatTrendPills row={row} suffix={cfg.unitSuffix} />
                    ) : (
                      row.lastDisplay && (
                        <span className="px-1.5 py-1 rounded-lg border bg-slate-50 border-slate-200 text-slate-600 text-[10px] font-extrabold tabular-nums">
                          {row.lastDisplay}
                        </span>
                      )
                    )}
                    {member.phone && (
                      <a
                        href={`tel:${member.phone}`}
                        className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-700"
                        title={`Call ${member.phone}`}
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleTarget(row)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition-all disabled:opacity-50 ${
                        inTarget
                          ? 'bg-amber-400 border-amber-500 text-indigo-950 hover:bg-rose-100 hover:border-rose-400 hover:text-rose-800'
                          : 'bg-white border-violet-300 text-violet-800 hover:bg-violet-600 hover:text-white hover:border-violet-700'
                      }`}
                    >
                      {inTarget ? (
                        <>
                          <UserCheck className="w-3.5 h-3.5" />
                          Target
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          Target
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {addPopup && (
        <AddToTargetModal
          key={`${addPopup.mode}-${addPopup.member?.id || 'bulk'}`}
          open={true}
          title={addPopup.title}
          monthKey={monthKey}
          goalLabel={cfg.goalLabel}
          goalOptions={cfg.goalOptions}
          defaultGoal={addPopup.defaultGoal}
          saving={bulkBusy || Boolean(addPopup.member && busyId === addPopup.member.id)}
          onConfirm={handleConfirmAddPopup}
          onClose={() => setAddPopup(null)}
        />
      )}
    </div>
  );
};

interface CategoryTargetPanelProps {
  category: CategoryTargetKey;
  monthKey: string;
  rows: CategoryFocusMemberRow[];
  fullHierarchy: HierarchyState;
  careUser: CareUser | null;
  targetsByMember: Record<string, CategoryTargetEntry>;
  requestedPeriodFilter?: TargetFilterValue;
  requestedPeriodTs?: number;
}

export const CategoryTargetPanel: React.FC<CategoryTargetPanelProps> = ({
  category,
  monthKey,
  rows,
  fullHierarchy,
  careUser,
  targetsByMember,
  requestedPeriodFilter,
  requestedPeriodTs,
}) => {
  const { recordsByMember } = useCare();
  const cfg = CATEGORY_FOCUS_CONFIGS[category];
  const isAcademy =
    category === 'elohim' || category === 'preaching_academy' || category === 'study';
  const [search, setSearch] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [quickBucket, setQuickBucket] = useState<string | null>(null);
  const [quickAddPopup, setQuickAddPopup] = useState<{
    mode: 'single' | 'bulk';
    member?: Member;
    members?: Member[];
    defaultGoal: number;
    title: string;
  } | null>(null);
  const [quickBusy, setQuickBusy] = useState(false);
  const [noteFilter, setNoteFilter] = useState<'all' | 'has_note' | 'no_note'>('all');
  const [periodFilter, setPeriodFilter] = useState<TargetFilterValue>(
    requestedPeriodFilter || 'all'
  );

  useEffect(() => {
    if (requestedPeriodFilter !== undefined) {
      setPeriodFilter(requestedPeriodFilter);
    }
  }, [requestedPeriodFilter, requestedPeriodTs]);
  const [goalFilter, setGoalFilter] = useState<number | 'all'>('all');
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerBucketFilter, setPickerBucketFilter] = useState<string>('all');
  const [pickerSelected, setPickerSelected] = useState<Set<string>>(new Set());
  const [pickerGoal, setPickerGoal] = useState<number>(cfg.defaultGoal);
  const [pickerPeriod, setPickerPeriod] = useState<TargetPeriod>('weekly');
  const [pickerWeekKey, setPickerWeekKey] = useState<string>('W1');
  const [pickerStartDate, setPickerStartDate] = useState<string>(`${monthKey}-01`);
  const [pickerEndDate, setPickerEndDate] = useState<string>(`${monthKey}-01`);
  const [pickerNote, setPickerNote] = useState('');
  const [pickerSaving, setPickerSaving] = useState(false);

  const rowsByMemberId = useMemo(() => {
    const map = new Map<string, CategoryFocusMemberRow>();
    rows.forEach((r) => map.set(r.member.id, r));
    return map;
  }, [rows]);

  const allTargetEntries = useMemo(() => {
    return rows
      .filter((r) => Boolean(targetsByMember[r.member.id]))
      .map((r) => {
        const target = targetsByMember[r.member.id];
        const goal = target.goalValue || cfg.defaultGoal;
        const progress = computeCategoryTargetProgress(
          category,
          recordsByMember[r.member.id],
          monthKey,
          r.value,
          goal,
          target
        );
        return { row: r, target, progress };
      });
  }, [rows, targetsByMember, category, recordsByMember, monthKey, cfg.defaultGoal]);

  const periodCounts = useMemo(() => {
    const weekCounts: Record<string, number> = { W1: 0, W2: 0, W3: 0, W4: 0, W5: 0 };
    let selectedDays = 0;
    allTargetEntries.forEach(({ target, progress }) => {
      if (progress.periodType === 'selected_days') {
        selectedDays += 1;
      } else if (progress.periodType === 'weekly') {
        const wk = target.weekKey || 'W1';
        weekCounts[wk] = (weekCounts[wk] || 0) + 1;
      }
    });
    return { weekCounts, selectedDays };
  }, [allTargetEntries]);

  const goalCounts = useMemo(() => {
    const c: Record<number, number> = {};
    allTargetEntries.forEach(({ target }) => {
      const g = target.goalValue || cfg.defaultGoal;
      c[g] = (c[g] || 0) + 1;
    });
    return c;
  }, [allTargetEntries, cfg.defaultGoal]);

  // Quick-pick strip (based on Last Month value when available, else current value)
  const hasLastMonthData = useMemo(
    () => rows.some((r) => r.lastValue !== undefined),
    [rows]
  );

  const quickPickRows = useMemo(() => {
    return rows.map((r) => ({
      ...r,
      matchVal: hasLastMonthData && r.lastValue !== undefined ? r.lastValue : r.value,
    }));
  }, [rows, hasLastMonthData]);

  const quickCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    cfg.buckets.forEach((b) => {
      counts[b.id] = 0;
    });
    quickPickRows.forEach((r) => {
      const synthetic: CategoryFocusMemberRow = { ...r, value: r.matchVal };
      cfg.buckets.forEach((b) => {
        if (b.match(synthetic)) counts[b.id] += 1;
      });
    });
    return counts;
  }, [cfg.buckets, quickPickRows]);

  const activeQuickMeta = quickBucket
    ? cfg.buckets.find((b) => b.id === quickBucket) || null
    : null;

  const activeQuickMembers = useMemo(() => {
    if (!activeQuickMeta) return [];
    return quickPickRows.filter((r) =>
      activeQuickMeta.match({ ...r, value: r.matchVal })
    );
  }, [activeQuickMeta, quickPickRows]);

  const handleConfirmQuickAdd = async (payload: {
    period: TargetPeriod;
    weekKey: string;
    startDate: string;
    endDate: string;
    goal: number;
    note: string;
  }) => {
    if (!careUser || !quickAddPopup) return;
    setErrorMsg(null);
    setQuickBusy(true);
    try {
      const periodSpec = {
        period: payload.period,
        weekKey: payload.weekKey,
        startDate: payload.startDate,
        endDate: payload.endDate,
      };
      if (quickAddPopup.mode === 'single' && quickAddPopup.member) {
        await saveCategoryTarget(
          category,
          monthKey,
          quickAddPopup.member,
          { note: payload.note, goalValue: payload.goal, ...periodSpec },
          careUser,
          true
        );
      } else if (quickAddPopup.members && quickAddPopup.members.length > 0) {
        const existingIds = new Set(Object.values(targetsByMember).map((t) => t.id));
        await batchAddCategoryTargets(
          category,
          monthKey,
          quickAddPopup.members,
          payload.note,
          payload.goal,
          careUser,
          existingIds,
          periodSpec
        );
      }
      setQuickAddPopup(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add to Target.');
    } finally {
      setQuickBusy(false);
    }
  };

  const summaryProgress = useMemo(() => {
    const total = allTargetEntries.length;
    if (total === 0) return { total: 0, reached: 0, avgPct: 0 };
    let reached = 0;
    let sumPct = 0;
    allTargetEntries.forEach(({ progress }) => {
      if (progress.reached) reached += 1;
      sumPct += progress.pct;
    });
    return { total, reached, avgPct: Math.round(sumPct / total) };
  }, [allTargetEntries]);

  const targetRows = useMemo(() => {
    let list = allTargetEntries;
    if (periodFilter === 'selected_days') {
      list = list.filter(({ progress }) => progress.periodType === 'selected_days');
    } else if (periodFilter !== 'all') {
      list = list.filter(
        ({ target, progress }) =>
          progress.periodType === 'weekly' && (target.weekKey || 'W1') === periodFilter
      );
    }
    if (goalFilter !== 'all') {
      list = list.filter(({ target }) => (target.goalValue || cfg.defaultGoal) === goalFilter);
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        ({ row, target }) =>
          memberMatchesSearch(row.member, search, fullHierarchy) ||
          (target.note || '').toLowerCase().includes(q)
      );
    }
    if (noteFilter === 'has_note') list = list.filter(({ target }) => Boolean(target.note?.trim()));
    if (noteFilter === 'no_note') list = list.filter(({ target }) => !target.note?.trim());

    return list;
  }, [allTargetEntries, periodFilter, goalFilter, cfg.defaultGoal, search, noteFilter, fullHierarchy]);

  const goalAchievedCount = summaryProgress.reached;

  const handleSaveNote = async (row: CategoryFocusMemberRow, target: CategoryTargetEntry) => {
    if (!careUser) return;
    const nextNote = draftNotes[row.member.id] ?? target.note ?? '';
    if (nextNote.trim() === (target.note || '').trim()) return;
    setErrorMsg(null);
    setBusyId(row.member.id);
    try {
      await saveCategoryTarget(
        category,
        monthKey,
        row.member,
        { note: nextNote, goalValue: target.goalValue },
        careUser,
        false
      );
      setDraftNotes((prev) => {
        const next = { ...prev };
        delete next[row.member.id];
        return next;
      });
      setSavedId(row.member.id);
      window.setTimeout(() => setSavedId((c) => (c === row.member.id ? null : c)), 1800);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to save note. Please check Firestore rules.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleGoalChange = async (
    row: CategoryFocusMemberRow,
    target: CategoryTargetEntry,
    nextGoal: number
  ) => {
    if (!careUser) return;
    setErrorMsg(null);
    setBusyId(row.member.id);
    try {
      await saveCategoryTarget(
        category,
        monthKey,
        row.member,
        { note: draftNotes[row.member.id] ?? target.note ?? '', goalValue: nextGoal },
        careUser,
        false
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update goal.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePeriodChange = async (
    row: CategoryFocusMemberRow,
    target: CategoryTargetEntry,
    next: { period: TargetPeriod; weekKey?: string; startDate?: string; endDate?: string }
  ) => {
    if (!careUser) return;
    setErrorMsg(null);
    setBusyId(row.member.id);
    try {
      await saveCategoryTarget(
        category,
        monthKey,
        row.member,
        {
          note: draftNotes[row.member.id] ?? target.note ?? '',
          goalValue: target.goalValue,
          period: next.period,
          weekKey: next.weekKey ?? target.weekKey ?? '',
          startDate: next.startDate ?? target.startDate ?? '',
          endDate: next.endDate ?? target.endDate ?? '',
        },
        careUser,
        false
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update target period.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateTasks = async (
    row: CategoryFocusMemberRow,
    target: CategoryTargetEntry,
    nextTasks: TargetTaskItem[]
  ) => {
    if (!careUser) return;
    setErrorMsg(null);
    setBusyId(row.member.id);
    try {
      await saveCategoryTarget(
        category,
        monthKey,
        row.member,
        {
          note: draftNotes[row.member.id] ?? target.note ?? '',
          goalValue: target.goalValue,
          tasks: nextTasks,
        },
        careUser,
        false
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update tasks.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (member: Member) => {
    setErrorMsg(null);
    setBusyId(member.id);
    try {
      await removeCategoryTarget(category, monthKey, member.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove target member.');
    } finally {
      setBusyId(null);
    }
  };

  const pickerCandidates = useMemo(() => {
    let list = rows;
    if (pickerBucketFilter !== 'all') {
      const b = cfg.buckets.find((x) => x.id === pickerBucketFilter);
      if (b) list = list.filter((r) => b.match(r));
    }
    if (pickerSearch.trim()) {
      list = list.filter((r) => memberMatchesSearch(r.member, pickerSearch, fullHierarchy));
    }
    return list;
  }, [rows, pickerBucketFilter, pickerSearch, fullHierarchy, cfg.buckets]);

  const togglePickerMember = (id: string) => {
    setPickerSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAddSelected = async () => {
    if (!careUser || pickerSelected.size === 0) return;
    setErrorMsg(null);
    setPickerSaving(true);
    try {
      const chosenMembers: Member[] = [];
      pickerSelected.forEach((id) => {
        const found = rowsByMemberId.get(id);
        if (found) chosenMembers.push(found.member);
      });
      const existingIds = new Set(Object.values(targetsByMember).map((t) => t.id));
      await batchAddCategoryTargets(
        category,
        monthKey,
        chosenMembers,
        pickerNote,
        pickerGoal,
        careUser,
        existingIds,
        {
          period: pickerPeriod,
          weekKey: pickerPeriod === 'weekly' ? pickerWeekKey : '',
          startDate: pickerPeriod === 'selected_days' ? pickerStartDate : '',
          endDate: pickerPeriod === 'selected_days' ? pickerEndDate : '',
        }
      );
      setPickerSelected(new Set());
      setPickerNote('');
      setPickerSearch('');
      setPickerOpen(false);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not save Target members. Please check Firestore rules.'
      );
    } finally {
      setPickerSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="care-card rounded-3xl p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-600 via-orange-600 to-rose-700 border border-amber-200 text-white flex items-center justify-center shadow-sm shrink-0">
              <Target className="w-5 h-5 text-amber-100" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-indigo-950">
                {cfg.title} Target · {formatMonthTitle(monthKey)}
              </h3>
              <p className="text-[11px] font-bold text-slate-600">
                <strong className="text-amber-700">{targetRows.length}</strong> selected target
                member(s) ·{' '}
                <strong className="text-emerald-700">{goalAchievedCount}</strong> goal reached
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setPickerSelected(new Set());
              setPickerNote('');
              setPickerGoal(cfg.defaultGoal);
              setPickerBucketFilter('all');
              setPickerPeriod('weekly');
              setPickerWeekKey('W1');
              setPickerStartDate(`${monthKey}-01`);
              setPickerEndDate(`${monthKey}-01`);
              setPickerOpen(true);
            }}
            className="care-btn-primary px-4 py-2 rounded-xl text-xs font-extrabold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-4 h-4 text-amber-300" />
            Select Members
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search target member or note..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
            />
          </div>
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'has_note', label: 'Has Note' },
                { id: 'no_note', label: 'No Note' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setNoteFilter(f.id)}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-extrabold cursor-pointer ${
                  noteFilter === f.id
                    ? 'bg-indigo-950 border-amber-400 text-amber-100'
                    : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
        <TargetSummaryBar
          monthKey={monthKey}
          total={summaryProgress.total}
          reached={summaryProgress.reached}
          avgPct={summaryProgress.avgPct}
          weekCounts={periodCounts.weekCounts}
          selectedDaysCount={periodCounts.selectedDays}
          periodFilter={periodFilter}
          onPeriodFilterChange={setPeriodFilter}
          goalOptions={cfg.goalOptions}
          goalCounts={goalCounts}
          goalFilter={goalFilter}
          onGoalFilterChange={setGoalFilter}
        />

        {/* Cute Tiny Quick-Pick Strip (Last Month basis when available!) */}
        <div className="pt-1.5 border-t border-purple-100 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[9px] font-black uppercase text-violet-800 mr-0.5">
              {hasLastMonthData ? 'Last Month:' : 'Quick Pick:'}
            </span>
            {cfg.buckets.map((b) => {
              const cnt = quickCounts[b.id] || 0;
              const isOpen = quickBucket === b.id;
              return (
                <button
                  key={`qp-${b.id}`}
                  type="button"
                  onClick={() => setQuickBucket(isOpen ? null : b.id)}
                  className={`px-2 py-1 rounded-xl border text-[10px] font-black inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                    isOpen
                      ? `bg-gradient-to-r ${b.activeCls} shadow-xs`
                      : `bg-white hover:bg-amber-50 border-purple-200 border-l-[3px] ${b.borderCls} text-indigo-950`
                  }`}
                >
                  <span>{b.short}</span>
                  <span
                    className={`px-1 rounded text-[9px] tabular-nums ${
                      isOpen ? 'bg-white/25 text-white' : 'bg-purple-100 text-indigo-900'
                    }`}
                  >
                    {cnt}
                  </span>
                </button>
              );
            })}
          </div>

          {activeQuickMeta && (
            <div className="rounded-2xl bg-amber-50/70 border border-amber-300 p-2 space-y-1.5 animate-pop">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <span className="text-[10px] font-black text-indigo-950">
                  {activeQuickMeta.label} ({activeQuickMembers.length}) ·{' '}
                  <span className="text-slate-500 font-bold">
                    {hasLastMonthData ? 'Last Month' : 'Current'}: {activeQuickMeta.sublabel}
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  {activeQuickMembers.some((m) => !targetsByMember[m.member.id]) && (
                    <button
                      type="button"
                      onClick={() => {
                        const toAdd = activeQuickMembers
                          .filter((m) => !targetsByMember[m.member.id])
                          .map((m) => m.member);
                        setQuickAddPopup({
                          mode: 'bulk',
                          members: toAdd,
                          defaultGoal: cfg.suggestedGoalForBucket(activeQuickMeta.id),
                          title: `Add ${toAdd.length} Member(s) to ${cfg.title} Target`,
                        });
                      }}
                      className="px-2 py-0.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-indigo-950 text-[10px] font-black cursor-pointer"
                    >
                      Add All
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setQuickBucket(null)}
                    className="p-0.5 text-slate-500 hover:text-indigo-950 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="max-h-40 overflow-y-auto care-scroll flex flex-wrap gap-1">
                {activeQuickMembers.length === 0 ? (
                  <p className="text-[10px] font-bold text-slate-500 px-1 py-1">
                    No members in this group.
                  </p>
                ) : (
                  activeQuickMembers.slice(0, 80).map((r) => {
                    const inT = Boolean(targetsByMember[r.member.id]);
                    return (
                      <button
                        key={`qpm-${r.member.id}`}
                        type="button"
                        disabled={inT}
                        onClick={() =>
                          setQuickAddPopup({
                            mode: 'single',
                            member: r.member,
                            defaultGoal: cfg.suggestedGoalForBucket(activeQuickMeta.id),
                            title: `Add ${r.member.name} to ${cfg.title} Target`,
                          })
                        }
                        className={`px-2 py-1 rounded-lg border text-[10px] font-extrabold inline-flex items-center gap-1 ${
                          inT
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 cursor-default'
                            : 'bg-white hover:bg-amber-100 border-purple-200 hover:border-amber-400 text-indigo-950 cursor-pointer'
                        }`}
                      >
                        <span className="truncate max-w-[130px]">{r.member.name}</span>
                        <span className="text-[9px] text-slate-500 tabular-nums">
                          {r.matchVal}
                          {cfg.unitSuffix}
                        </span>
                        {inT ? (
                          <Check className="w-2.5 h-2.5 text-emerald-600" />
                        ) : (
                          <Plus className="w-2.5 h-2.5 text-violet-700" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl bg-rose-50 border border-rose-400 px-3.5 py-2.5 flex items-center gap-2 text-xs font-bold text-rose-800">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1">{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {targetRows.length === 0 ? (
        <div className="care-card rounded-3xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-black text-indigo-950">
              No members in {cfg.title} Target list yet
            </p>
            <p className="text-xs font-semibold text-slate-500">
              Click <strong>Select Members</strong> to pick members and add a care note, or add
              members straight from <strong>Focus</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className="care-btn-primary px-4 py-2 rounded-xl text-xs font-extrabold text-white inline-flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-4 h-4 text-amber-300" />
            Select Members
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
          {targetRows.map(({ row, target, progress }, idx) => {
            const { member } = row;
            const f = getMemberHierarchyFields(member, fullHierarchy);
            const noteVal = draftNotes[member.id] ?? target.note ?? '';
            const isDirty = noteVal.trim() !== (target.note || '').trim();
            const isBusy = busyId === member.id;
            const goal = target.goalValue || cfg.defaultGoal;
            const reached = progress.reached;

            return (
              <div
                key={member.id}
                className={`care-card rounded-2xl p-3.5 border-l-4 space-y-2.5 ${
                  reached ? 'border-l-emerald-500' : 'border-l-amber-500'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="min-w-[24px] h-6 px-1 rounded-lg bg-amber-100 text-amber-950 text-[10px] font-black tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => emitOpenMemberProfile(member)}
                        className="font-black text-xs sm:text-sm text-indigo-950 hover:text-violet-700 hover:underline truncate block text-left cursor-pointer"
                      >
                        {member.name}
                      </button>
                      <p className="text-[10px] font-bold text-slate-500 truncate">
                        {f.area} · {f.age} · G{stripPrefixNum(f.group)} · U{stripPrefixNum(f.unit)}
                        {member.lifeNumber ? ` · ${formatLifeNumber(member.lifeNumber, careUser, member.id)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {member.phone && (
                      <a
                        href={`tel:${member.phone}`}
                        className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-300 text-sky-700"
                        title={`Call ${member.phone}`}
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRemove(member)}
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 cursor-pointer disabled:opacity-50"
                      title="Remove from Target list"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="bg-purple-50/60 border border-purple-100 rounded-xl px-2.5 py-2 space-y-2">
                  <TargetProgressBar
                    achieved={progress.achieved}
                    goal={progress.goal}
                    pct={progress.pct}
                    reached={progress.reached}
                    unitLabel={cfg.unitSuffix}
                    periodLabel={progress.periodLabel}
                  />

                  <TargetPeriodSelector
                    monthKey={monthKey}
                    period={target.period || 'monthly'}
                    weekKey={target.weekKey || 'W1'}
                    startDate={target.startDate || ''}
                    endDate={target.endDate || ''}
                    disabled={isBusy}
                    onChange={(next) => handlePeriodChange(row, target, next)}
                  />

                  {isAcademy && (target.period === 'weekly' || target.period === 'selected_days') && (
                    <p className="text-[9px] font-bold text-slate-500">
                      Academy progress tracks overall completion % for this target period.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-purple-100">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-extrabold text-slate-600">
                        Overall: <strong className="text-indigo-950">{row.displayBadge}</strong>
                      </span>
                      <CatTrendPills row={row} suffix={cfg.unitSuffix} />
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-extrabold uppercase text-slate-500">
                        Goal:
                      </span>
                      {cfg.goalOptions.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleGoalChange(row, target, opt.value)}
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-black border cursor-pointer ${
                            goal === opt.value
                              ? 'bg-indigo-950 border-amber-400 text-amber-200'
                              : 'bg-white border-purple-200 text-slate-600 hover:border-amber-400'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <TargetTasksSection
                  member={member}
                  monthKey={monthKey}
                  targetWeekKey={target.weekKey}
                  tasks={target.tasks || []}
                  existingRecord={recordsByMember[member.id]}
                  fullHierarchy={fullHierarchy}
                  careUser={careUser}
                  disabled={isBusy}
                  onUpdateTasks={(nextTasks) => handleUpdateTasks(row, target, nextTasks)}
                />

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-extrabold uppercase text-amber-800 inline-flex items-center gap-1">
                      <StickyNote className="w-3 h-3" />
                      Note
                    </label>
                    {savedId === member.id && (
                      <span className="text-[10px] font-extrabold text-emerald-700 inline-flex items-center gap-0.5">
                        <Check className="w-3 h-3" />
                        Saved
                      </span>
                    )}
                    {!isDirty && savedId !== member.id && target.updatedByName && (
                      <span className="text-[9px] font-bold text-slate-400 truncate max-w-[160px]">
                        by {target.updatedByName}
                      </span>
                    )}
                  </div>
                  <div className="flex items-start gap-1.5">
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={noteVal}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({ ...prev, [member.id]: e.target.value }))
                      }
                      onBlur={() => {
                        if (isDirty) void handleSaveNote(row, target);
                      }}
                      placeholder="Write follow-up note, prayer point, or plan..."
                      className="flex-1 px-2.5 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-semibold text-slate-800 outline-none focus:border-amber-500 resize-none"
                    />
                    <button
                      type="button"
                      disabled={!isDirty || isBusy}
                      onClick={() => handleSaveNote(row, target)}
                      className={`px-2.5 py-2 rounded-xl border text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                        isDirty
                          ? 'bg-emerald-600 border-emerald-700 text-white hover:bg-emerald-700'
                          : 'bg-slate-100 border-slate-200 text-slate-500'
                      }`}
                    >
                      <Save className="w-3.5 h-3.5" />
                      Save
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {pickerOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[10150] bg-indigo-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPickerOpen(false);
            }}
          >
            <div className="w-full max-w-2xl rounded-3xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden flex flex-col max-h-[88vh] animate-pop">
              <div className="px-4 py-3 bg-gradient-to-r from-indigo-950 via-purple-950 to-amber-900 border-b-2 border-amber-400 flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <UserPlus className="w-5 h-5 text-amber-300 shrink-0" />
                  <h3 className="text-sm sm:text-base font-black truncate" style={{ color: '#FFFFFF' }}>
                    Select Members · {cfg.title} Target ({formatMonthTitle(monthKey)})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="p-1.5 rounded-xl bg-white/15 text-white cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 bg-purple-50 border-b border-purple-200 space-y-2.5 shrink-0">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[160px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      placeholder="Search name, Life No, phone..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white border border-purple-300 text-xs font-bold outline-none focus:border-amber-500"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPickerBucketFilter('all')}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-black uppercase cursor-pointer ${
                        pickerBucketFilter === 'all'
                          ? 'bg-indigo-950 border-amber-400 text-amber-200'
                          : 'bg-white border-purple-200 text-slate-700'
                      }`}
                    >
                      All
                    </button>
                    {cfg.buckets.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setPickerBucketFilter(b.id)}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-black cursor-pointer ${
                          pickerBucketFilter === b.id
                            ? 'bg-indigo-950 border-amber-400 text-amber-200'
                            : 'bg-white border-purple-200 text-slate-700 hover:border-amber-400'
                        }`}
                      >
                        {b.short}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="bg-white/80 border border-purple-200 rounded-xl p-2 space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-indigo-900 block">
                    Target Period (W1–W5 / Selected Days)
                  </label>
                  <TargetPeriodSelector
                    monthKey={monthKey}
                    period={pickerPeriod}
                    weekKey={pickerWeekKey}
                    startDate={pickerStartDate}
                    endDate={pickerEndDate}
                    compact={false}
                    onChange={(next) => {
                      setPickerPeriod(next.period);
                      if (next.weekKey) setPickerWeekKey(next.weekKey);
                      if (next.startDate !== undefined) setPickerStartDate(next.startDate);
                      if (next.endDate !== undefined) setPickerEndDate(next.endDate);
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="space-y-1">
                    <label className="text-[10px] font-extrabold uppercase text-indigo-900">
                      {cfg.goalLabel}
                    </label>
                    <div className="flex items-center gap-1">
                      {cfg.goalOptions.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setPickerGoal(opt.value)}
                          className={`flex-1 py-1.5 rounded-lg border text-[11px] font-black cursor-pointer ${
                            pickerGoal === opt.value
                              ? 'bg-amber-400 border-amber-500 text-indigo-950'
                              : 'bg-white border-purple-200 text-slate-600'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-[10px] font-extrabold uppercase text-amber-800">
                      Initial Note (Optional)
                    </label>
                    <input
                      type="text"
                      maxLength={1000}
                      value={pickerNote}
                      onChange={(e) => setPickerNote(e.target.value)}
                      placeholder="Write follow-up note or plan..."
                      className="w-full px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-semibold outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-600">
                  <span>
                    Showing {pickerCandidates.length} member(s) · Selected:{' '}
                    <strong className="text-violet-700">{pickerSelected.size}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPickerSelected(new Set(pickerCandidates.map((c) => c.member.id)))
                      }
                      className="text-violet-700 hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setPickerSelected(new Set())}
                      className="text-rose-700 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-purple-100 care-scroll">
                {pickerCandidates.length === 0 ? (
                  <p className="py-10 text-center text-xs font-bold text-slate-500">
                    No members match your filter.
                  </p>
                ) : (
                  pickerCandidates.map((row) => {
                    const { member } = row;
                    const checked = pickerSelected.has(member.id);
                    const already = Boolean(targetsByMember[member.id]);
                    const f = getMemberHierarchyFields(member, fullHierarchy);
                    return (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => togglePickerMember(member.id)}
                        className={`w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                          checked ? 'bg-amber-50' : 'hover:bg-purple-50/50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-violet-700 border-violet-800 text-white'
                                : 'bg-white border-purple-300'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-indigo-950 truncate flex items-center gap-1.5">
                              <span className="truncate">{member.name}</span>
                              {already && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-400 text-amber-900 text-[9px] font-black shrink-0">
                                  In Target
                                </span>
                              )}
                            </p>
                            <p className="text-[10px] font-bold text-slate-500 truncate">
                              {f.area} · {f.age} · G{stripPrefixNum(f.group)} · U
                              {stripPrefixNum(f.unit)}
                              {member.lifeNumber ? ` · ${formatLifeNumber(member.lifeNumber, careUser, member.id)}` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-lg bg-purple-100 text-indigo-950 text-[10px] font-black tabular-nums shrink-0">
                          {row.displayBadge}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="px-4 py-3 bg-white border-t border-purple-200 flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPickerOpen(false)}
                  className="px-4 py-2 rounded-xl border border-purple-200 text-xs font-extrabold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={pickerSelected.size === 0 || pickerSaving}
                  onClick={handleAddSelected}
                  className="care-btn-primary px-5 py-2 rounded-xl text-xs font-extrabold text-white cursor-pointer disabled:opacity-50"
                >
                  {pickerSaving
                    ? 'Saving...'
                    : `Add Selected (${pickerSelected.size}) to Target`}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      {quickAddPopup && (
        <AddToTargetModal
          key={`q-${quickAddPopup.mode}-${quickAddPopup.member?.id || 'bulk'}`}
          open={true}
          title={quickAddPopup.title}
          monthKey={monthKey}
          goalLabel={cfg.goalLabel}
          goalOptions={cfg.goalOptions}
          defaultGoal={quickAddPopup.defaultGoal}
          saving={quickBusy}
          onConfirm={handleConfirmQuickAdd}
          onClose={() => setQuickAddPopup(null)}
        />
      )}
    </div>
  );
};
