import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ReasonCategoryGroup } from '../utils/memberMeta';
import { setCodeLang, useCodeTranslator } from '../utils/codeTranslator';
import { CodeLangButton } from './CodeLangButton';
import { Eraser, Search, X } from 'lucide-react';

interface ReasonCodePickerModalProps {
  open: boolean;
  title: string;
  memberName: string;
  currentValue: string;
  groups: ReasonCategoryGroup[];
  onSelect: (value: string) => void;
  onClose: () => void;
}

export const ReasonCodePickerModal: React.FC<ReasonCodePickerModalProps> = ({
  open,
  title,
  memberName,
  currentValue,
  groups,
  onSelect,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [otherNote, setOtherNote] = useState('');

  useEffect(() => {
    if (!open) return;
    setCodeLang('en');
    setSearch('');
    const cur = currentValue.trim();
    if (cur.startsWith('312:') || cur.startsWith('496:')) setOtherNote(cur.slice(4).trim());
    else setOtherNote('');
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, currentValue]);

  const allTexts = useMemo(() => {
    const arr: string[] = [title];
    groups.forEach((g) => {
      arr.push(g.title);
      g.options.forEach((o) => {
        arr.push(o.mainItem);
        arr.push(o.label);
      });
    });
    return arr;
  }, [groups, title]);
  const { t } = useCodeTranslator(allTexts);

  const activeCode = currentValue.trim().split(/[\s:]/)[0];

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return groups;
    return groups
      .map((g) => ({
        ...g,
        options: g.options.filter(
          (o) =>
            o.code.toLowerCase().includes(q) ||
            o.label.toLowerCase().includes(q) ||
            o.mainItem.toLowerCase().includes(q) ||
            g.title.toLowerCase().includes(q) ||
            t(o.label).toLowerCase().includes(q) ||
            t(o.mainItem).toLowerCase().includes(q) ||
            t(g.title).toLowerCase().includes(q)
        ),
      }))
      .filter((g) => g.options.length > 0);
  }, [groups, search, t]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10020] bg-indigo-950/75 flex items-center justify-center p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-3xl max-h-[90dvh] rounded-3xl bg-[#faf6ee] border-2 border-amber-400 shadow-2xl flex flex-col overflow-hidden animate-pop">
        {/* Royal Header */}
        <div className="bg-gradient-to-r from-rose-950 via-purple-950 to-indigo-950 px-4 py-3 border-b-2 border-amber-400 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h3 style={{ color: '#FFFFFF' }} className="text-sm sm:text-base font-extrabold truncate">
              {t(title)}
            </h3>
            <p className="text-[11px] font-bold text-amber-200 truncate">
              {memberName} {activeCode ? `· Current: ${activeCode}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <CodeLangButton />
            {currentValue && (
              <button
                type="button"
                onClick={() => {
                  onSelect('');
                  onClose();
                }}
                className="px-2.5 py-1.5 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 border border-rose-300/70 text-rose-100 text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
              >
                <Eraser className="w-3 h-3" />
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Bar */}
        <div className="px-3 py-2 bg-white border-b border-amber-200 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code (e.g. 201, 276, 303) or reason..."
              className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-purple-50/40 border border-purple-200 text-xs font-bold outline-none focus:border-amber-500"
            />
          </div>
        </div>

        {/* Categorized Code List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {filteredGroups.length === 0 ? (
            <p className="py-10 text-center text-xs font-bold text-slate-500">
              {groups.length === 0
                ? 'Reason options list is pending.'
                : 'No reasons match your search.'}
            </p>
          ) : (
            filteredGroups.map((g) => {
              // Group options inside this Category by Main Item (preserving chart order!)
              const subGroups: { mainItem: string; options: typeof g.options }[] = [];
              g.options.forEach((opt) => {
                let sg = subGroups.find((x) => x.mainItem === opt.mainItem);
                if (!sg) {
                  sg = { mainItem: opt.mainItem, options: [] };
                  subGroups.push(sg);
                }
                sg.options.push(opt);
              });

              return (
                <div key={g.id} className="rounded-2xl border-2 border-amber-300/70 bg-white overflow-hidden shadow-xs">
                  {/* Category Header */}
                  <div className={`px-3.5 py-2 text-xs font-black uppercase tracking-wider flex items-center justify-between ${g.headerCls}`}>
                    <span>{t(g.title)}</span>
                    <span className="px-2 py-0.5 rounded-full bg-white/20 text-[10px] font-extrabold tabular-nums">
                      {g.options.length}
                    </span>
                  </div>

                  {/* Nested Main Items inside Category */}
                  <div className="p-2 space-y-2 bg-slate-50/70">
                    {subGroups.map((sg) => (
                      <div
                        key={sg.mainItem}
                        className="rounded-xl border border-purple-200/90 bg-white overflow-hidden"
                      >
                        <div className={`px-3 py-1 text-[10px] font-extrabold uppercase tracking-wide flex items-center justify-between border-b border-purple-100 ${g.badgeCls}`}>
                          <span>{t(sg.mainItem)}</span>
                          <span className="opacity-85 tabular-nums">{sg.options.length}</span>
                        </div>
                        <div className="divide-y divide-purple-50">
                          {sg.options.map((o) => {
                            const selected = activeCode === o.code;
                            return (
                              <button
                                key={o.code}
                                type="button"
                                onClick={() => {
                                  if (o.code === '312' || o.code === '496') {
                                    const note = otherNote.trim();
                                    onSelect(note ? `${o.code}: ${note.slice(0, 150)}` : o.code);
                                  } else {
                                    onSelect(o.code);
                                  }
                                  onClose();
                                }}
                                className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-all cursor-pointer ${
                                  selected
                                    ? 'bg-amber-50 ring-1 ring-inset ring-amber-400'
                                    : 'hover:bg-purple-50/60'
                                }`}
                              >
                                <span
                                  className={`min-w-[42px] px-1.5 py-0.5 rounded-lg border text-[11px] font-black text-center tabular-nums shrink-0 ${
                                    selected ? 'bg-indigo-950 border-amber-400 text-amber-200' : g.badgeCls
                                  }`}
                                >
                                  {o.code}
                                </span>
                                <p className="text-xs font-bold text-slate-800 leading-snug flex-1 min-w-0">
                                  {t(o.label)}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}

          {/* Optional note field for custom reason codes (312 / 496: "Write other reasons.") */}
          {(() => {
            const customCode = groups
              .flatMap((g) => g.options)
              .find((o) => o.code === '312' || o.code === '496')?.code;
            if (!customCode) return null;
            return (
              <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3 space-y-1.5">
                <p className="text-[11px] font-extrabold text-amber-900">
                  {customCode} · Custom Note (Optional — then click {customCode} above)
                </p>
                <input
                  type="text"
                  maxLength={140}
                  value={otherNote}
                  onChange={(e) => setOtherNote(e.target.value)}
                  placeholder="Type other reason..."
                  className="w-full px-2.5 py-1.5 rounded-xl bg-white border border-amber-400 text-xs font-bold outline-none focus:border-violet-500"
                />
              </div>
            );
          })()}
        </div>
      </div>
    </div>,
    document.body
  );
};
