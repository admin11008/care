import React, { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

interface CompactSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  focusRingClass?: string;
}

export const CompactSearch: React.FC<CompactSearchProps> = ({
  value,
  onChange,
  placeholder = 'Search name / Life No...',
  focusRingClass = 'focus:border-pink-400',
}) => {
  const [open, setOpen] = useState<boolean>(Boolean(value.trim()));
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        if (!value.trim()) setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, value]);

  if (!open && !value.trim()) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-7 h-7 rounded-lg bg-white hover:bg-amber-50 border border-purple-200 hover:border-amber-400 text-indigo-900 flex items-center justify-center cursor-pointer transition-all shrink-0"
        title={placeholder}
        aria-label="Search"
      >
        <Search className="w-3.5 h-3.5" />
      </button>
    );
  }

  return (
    <div ref={wrapperRef} className="relative w-[155px] sm:w-[185px] shrink-0">
      <Search className="w-3.5 h-3.5 text-violet-600 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            if (value) onChange('');
            setOpen(false);
          }
        }}
        placeholder={placeholder}
        className={`w-full pl-7 pr-6 py-1 rounded-lg bg-white border border-purple-200 text-[11px] font-semibold outline-none ${focusRingClass}`}
      />
      <button
        type="button"
        onClick={() => {
          onChange('');
          setOpen(false);
        }}
        className="w-5 h-5 rounded-md hover:bg-slate-100 text-slate-500 flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
        title="Close search"
        aria-label="Clear search"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
};
