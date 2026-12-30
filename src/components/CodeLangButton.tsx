import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Globe, Search } from 'lucide-react';
import { useCodeLang, WORLD_LANGUAGES } from '../utils/codeTranslator';

export const CodeLangButton: React.FC = () => {
  const [lang, setLang] = useCodeLang();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [rect, setRect] = useState<DOMRect | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const current = useMemo(
    () => WORLD_LANGUAGES.find((l) => l.code === lang) || WORLD_LANGUAGES[0],
    [lang]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return WORLD_LANGUAGES;
    return WORLD_LANGUAGES.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [search]);

  useEffect(() => {
    if (!open) return;
    setSearch('');
    const t = window.setTimeout(() => searchRef.current?.focus(), 20);
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popRef.current?.contains(target) || btnRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (open) {
      setOpen(false);
      return;
    }
    setRect(e.currentTarget.getBoundingClientRect());
    setOpen(true);
  };

  const popWidth = 250;
  const left = rect
    ? Math.max(8, Math.min(window.innerWidth - popWidth - 8, rect.right - popWidth))
    : 16;
  const top = rect
    ? Math.min(window.innerHeight - 360, rect.bottom + 6)
    : 64;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        className={`h-7 px-2 rounded-xl border text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition-all shrink-0 ${
          lang !== 'en'
            ? 'bg-amber-300 border-amber-400 text-indigo-950 shadow-xs'
            : 'bg-white/15 hover:bg-white/25 border-white/30 text-white'
        }`}
        title={`Language: ${current.name} (${current.nativeName})`}
        aria-label="Select Language"
      >
        <Globe className="w-3.5 h-3.5 shrink-0" />
        <span className="uppercase">{lang === 'zh-CN' ? 'ZH' : lang === 'zh-TW' ? 'TW' : lang}</span>
      </button>

      {open &&
        createPortal(
          <div
            ref={popRef}
            onClick={(e) => e.stopPropagation()}
            style={{ top: `${Math.max(12, top)}px`, left: `${left}px`, width: `${popWidth}px` }}
            className="fixed z-[10100] rounded-2xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden flex flex-col max-h-[340px] animate-pop"
          >
            <div className="p-2 bg-gradient-to-r from-indigo-950 to-purple-950 border-b border-amber-400/70">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search language..."
                  className="w-full pl-8 pr-2 py-1.5 rounded-xl bg-white text-[11px] font-bold text-slate-900 outline-none"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-purple-50">
              {filtered.map((l) => {
                const active = l.code === lang;
                return (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => {
                      setLang(l.code);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs cursor-pointer transition-colors ${
                      active
                        ? 'bg-amber-50 text-indigo-950 font-extrabold'
                        : 'hover:bg-purple-50 text-slate-800 font-semibold'
                    }`}
                  >
                    <div className="min-w-0 truncate">
                      <span>{l.nativeName}</span>
                      {l.nativeName !== l.name && (
                        <span className="text-[10px] text-slate-500 ml-1.5">{l.name}</span>
                      )}
                    </div>
                    {active && <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[3] shrink-0" />}
                  </button>
                );
              })}
              {filtered.length === 0 && (
                <p className="py-5 text-center text-[11px] font-bold text-slate-400">
                  No language found
                </p>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
