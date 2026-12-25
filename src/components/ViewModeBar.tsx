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
    activeClass: 'bg-gradient-to-r from-violet-500 to-purple-500 text-white shadow-sm',
  },
  grid: {
    label: 'Grid',
    icon: <LayoutGrid className="w-3.5 h-3.5" />,
    activeClass: 'bg-gradient-to-r from-pink-500 to-rose-500 text-white shadow-sm',
  },
  list: {
    label: 'List',
    icon: <List className="w-3.5 h-3.5" />,
    activeClass: 'bg-gradient-to-r from-sky-500 to-blue-500 text-white shadow-sm',
  },
  summary: {
    label: 'Summary',
    icon: <BarChart2 className="w-3.5 h-3.5" />,
    activeClass: 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-sm',
  },
};

export const ViewModeBar: React.FC<ViewModeBarProps> = ({
  value,
  onChange,
  modes = ['table', 'grid', 'list', 'summary'],
}) => {
  return (
    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-purple-50/90 border border-purple-100">
      {modes.map((m) => {
        const meta = MODE_META[m];
        const active = value === m;
        return (
          <button
            key={m}
            type="button"
            onClick={() => onChange(m)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold flex items-center gap-1 transition-all cursor-pointer ${
              active ? meta.activeClass : 'text-slate-500 hover:text-slate-800 hover:bg-white/70'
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
};
