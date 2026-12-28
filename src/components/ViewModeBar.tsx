import React from 'react';
import { BarChart2, LayoutGrid, List, Table2 } from 'lucide-react';

export type ViewMode = 'table' | 'grid' | 'list' | 'summary';

interface ViewModeBarProps {
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
  modes?: ViewMode[];
}

const MODE_META: Record<
  ViewMode,
  { label: string; icon: React.ReactNode; activeClass: string }
> = {
  table: {
    label: 'Table',
    icon: <Table2 className="w-3.5 h-3.5" />,
    activeClass: 'bg-gradient-to-r from-indigo-950 to-purple-900 text-amber-50 border border-amber-400/70 shadow-sm',
  },
  grid: {
    label: 'Grid',
    icon: <LayoutGrid className="w-3.5 h-3.5" />,
    activeClass: 'bg-gradient-to-r from-purple-950 to-indigo-900 text-amber-50 border border-amber-400/70 shadow-sm',
  },
  list: {
    label: 'List',
    icon: <List className="w-3.5 h-3.5" />,
    activeClass: 'bg-gradient-to-r from-slate-900 to-indigo-950 text-amber-50 border border-amber-400/70 shadow-sm',
  },
  summary: {
    label: 'Summary',
    icon: <BarChart2 className="w-3.5 h-3.5" />,
    activeClass: 'bg-gradient-to-r from-amber-700 to-indigo-950 text-amber-50 border border-amber-300/70 shadow-sm',
  },
};

const DEFAULT_MODES: ViewMode[] = ['table', 'grid', 'list', 'summary'];

export const ViewModeBar: React.FC<ViewModeBarProps> = React.memo(({
  value,
  onChange,
  modes = DEFAULT_MODES,
}) => {
  return (
    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-amber-50/70 border border-amber-300/50">
      {modes.map((m) => {
        const meta = MODE_META[m];
        const active = value === m;
        return (
          <button
            key={m}
            type="button"
            onClick={() => onChange(m)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1 transition-all cursor-pointer ${
              active ? meta.activeClass : 'text-slate-700 hover:text-slate-900 hover:bg-white/70'
            }`}
            title={`${meta.label} View`}
          >
            {meta.icon}
            <span className="hidden sm:inline">{meta.label}</span>
          </button>
        );
      })}
    </div>
  );
});
