import React, { useMemo, useRef, useState } from 'react';
import {
  detectProviderLabel,
  extractHostname,
  formatRichLinkToken,
  getFaviconUrl,
  getSmartLinkTitle,
  isSafeHttpUrl,
  parseRichNoteTokens,
  resolveEmbedUrl,
  splitRichNote,
  type RichLinkMode,
} from '../utils/richLinks';
import {
  Bookmark,
  Code2,
  ExternalLink,
  Eye,
  Globe,
  Link2,
  PenLine,
  Plus,
  Trash2,
  X,
} from 'lucide-react';

/* =========================================================================
   Rich Link Cards (Bookmark / Embed / Inline Link Pill)
   ========================================================================= */

const FaviconImg: React.FC<{ url: string; className?: string }> = ({ url, className = 'w-4 h-4' }) => {
  const [failed, setFailed] = useState(false);
  if (failed) return <Globe className={`${className} text-indigo-500 shrink-0`} />;
  return (
    <img
      src={getFaviconUrl(url)}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={`${className} rounded-xs shrink-0 object-contain`}
    />
  );
};

export const RichBookmarkCard: React.FC<{
  url: string;
  title: string;
  compact?: boolean;
}> = ({ url, title, compact = false }) => {
  const host = extractHostname(url);
  const provider = detectProviderLabel(url);
  if (!isSafeHttpUrl(url)) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`group flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-white to-amber-50/60 border border-amber-300/90 hover:border-violet-500 hover:shadow-md transition-all no-underline ${
        compact ? 'px-2.5 py-1.5' : 'px-3 py-2.5'
      }`}
    >
      <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center shrink-0">
        <FaviconImg url={url} className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="px-1.5 py-0.2 rounded bg-amber-100 border border-amber-300 text-amber-900 text-[9px] font-black uppercase shrink-0">
            Bookmark
          </span>
          <span className="text-xs font-extrabold text-indigo-950 truncate group-hover:text-violet-700">
            {title || host}
          </span>
        </div>
        <p className="text-[10px] font-semibold text-slate-500 truncate mt-0.5">
          {provider} · {url}
        </p>
      </div>
      <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-violet-600 shrink-0" />
    </a>
  );
};

export const RichEmbedCard: React.FC<{
  url: string;
  title: string;
  compact?: boolean;
}> = ({ url, title, compact = false }) => {
  const resolved = resolveEmbedUrl(url);
  const host = extractHostname(url);
  if (!resolved) {
    return <RichBookmarkCard url={url} title={title} compact={compact} />;
  }
  const heightCls =
    resolved.kind === 'audio'
      ? 'h-[152px]'
      : resolved.kind === 'video'
      ? compact
        ? 'aspect-video max-h-[180px]'
        : 'aspect-video max-h-[360px]'
      : compact
      ? 'h-[180px]'
      : 'h-[320px]';

  return (
    <div className="rounded-xl bg-white border-2 border-indigo-200 overflow-hidden shadow-xs">
      <div className="px-2.5 py-1.5 bg-gradient-to-r from-indigo-950 to-purple-900 text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Code2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="text-[10px] font-black truncate">{title || host}</span>
          <span className="px-1.5 py-0.2 rounded bg-white/15 text-amber-200 text-[8px] font-bold shrink-0">
            {resolved.provider}
          </span>
        </div>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-amber-100 text-[9px] font-extrabold shrink-0 no-underline"
        >
          Open <ExternalLink className="w-2.5 h-2.5" />
        </a>
      </div>
      <div className={`w-full bg-slate-900/5 ${heightCls}`}>
        <iframe
          src={resolved.embedUrl}
          title={title || resolved.provider}
          loading="lazy"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-forms"
          referrerPolicy="no-referrer-when-downgrade"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="w-full h-full border-0"
        />
      </div>
      <p className="px-2.5 py-1 text-[9px] font-semibold text-slate-400 bg-slate-50 border-t border-slate-100 truncate">
        If the site blocks embedding, click <span className="font-extrabold text-indigo-700">Open</span> above · {host}
      </p>
    </div>
  );
};

export const RichLinkPill: React.FC<{ url: string; title: string }> = ({ url, title }) => {
  if (!isSafeHttpUrl(url)) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 text-indigo-900 text-[11px] font-extrabold max-w-full align-middle no-underline"
      title={url}
    >
      <FaviconImg url={url} className="w-3 h-3" />
      <span className="truncate max-w-[220px]">{title || extractHostname(url)}</span>
      <ExternalLink className="w-2.5 h-2.5 text-indigo-500 shrink-0" />
    </a>
  );
};

/**
 * Renders any note string containing plain text, bare URLs, and
 * `[[bookmark|url|title]]` / `[[embed|url|title]]` / `[[link|url|title]]` tokens.
 */
export const RichNoteContent: React.FC<{
  text: string;
  compact?: boolean;
  className?: string;
}> = ({ text, compact = false, className = '' }) => {
  const parts = useMemo(() => splitRichNote(text), [text]);
  if (!text.trim()) return null;

  return (
    <div className={`space-y-1.5 ${className}`}>
      {parts.map((part, idx) => {
        if (part.type === 'text') {
          if (!part.content.trim()) return null;
          return (
            <p
              key={idx}
              className={`whitespace-pre-wrap break-words font-semibold text-slate-700 leading-relaxed ${
                compact ? 'text-[10px]' : 'text-xs sm:text-sm'
              }`}
            >
              {part.content.trim()}
            </p>
          );
        }
        if (part.type === 'url') {
          return <RichLinkPill key={idx} url={part.url} title={extractHostname(part.url)} />;
        }
        if (part.mode === 'embed') {
          return <RichEmbedCard key={idx} url={part.url} title={part.title} compact={compact} />;
        }
        if (part.mode === 'bookmark') {
          return <RichBookmarkCard key={idx} url={part.url} title={part.title} compact={compact} />;
        }
        return <RichLinkPill key={idx} url={part.url} title={part.title} />;
      })}
    </div>
  );
};

/* =========================================================================
   RichNoteEditor — Notion-style paste-to-embed/bookmark/link editor!
   ========================================================================= */

interface PendingLink {
  url: string;
  title: string;
  selStart: number;
  selEnd: number;
  manual?: boolean;
}

interface RichNoteEditorProps {
  value: string;
  onChange: (next: string) => void;
  readOnly?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
}

export const RichNoteEditor: React.FC<RichNoteEditorProps> = ({
  value,
  onChange,
  readOnly = false,
  autoFocus = false,
  placeholder = 'Write visit notes here (no limit)... Paste any link for Bookmark / Embed / Link options!',
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [view, setView] = useState<'write' | 'preview'>(readOnly ? 'preview' : 'write');
  const [pending, setPending] = useState<PendingLink | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualUrl, setManualUrl] = useState('');
  const [manualTitle, setManualTitle] = useState('');

  const tokens = useMemo(() => parseRichNoteTokens(value), [value]);

  const insertToken = (mode: RichLinkMode, link: PendingLink) => {
    const token = formatRichLinkToken(mode, link.url, link.title);
    const before = value.slice(0, link.selStart);
    const after = value.slice(link.selEnd);
    const padBefore = before && !before.endsWith('\n') && mode !== 'link' ? '\n' : '';
    const padAfter = after && !after.startsWith('\n') && mode !== 'link' ? '\n' : '';
    const next = `${before}${padBefore}${token}${padAfter}${after}`;
    onChange(next);
    setPending(null);
    window.setTimeout(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      const pos = before.length + padBefore.length + token.length + padAfter.length;
      el.setSelectionRange(pos, pos);
    }, 0);
  };

  const insertPlainUrl = (link: PendingLink) => {
    const before = value.slice(0, link.selStart);
    const after = value.slice(link.selEnd);
    onChange(`${before}${link.url}${after}`);
    setPending(null);
    window.setTimeout(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      const pos = before.length + link.url.length;
      el.setSelectionRange(pos, pos);
    }, 0);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (readOnly) return;
    const pasted = (e.clipboardData.getData('text/plain') || '').trim();
    if (!pasted || /\s/.test(pasted) || !isSafeHttpUrl(pasted)) return;

    e.preventDefault();
    const el = e.currentTarget;
    const selStart = el.selectionStart ?? value.length;
    const selEnd = el.selectionEnd ?? selStart;
    setPending({
      url: pasted,
      title: getSmartLinkTitle(pasted),
      selStart,
      selEnd,
    });
  };

  const convertTokenMode = (rawToken: string, newMode: RichLinkMode) => {
    const idx = tokens.findIndex((t) => t.raw === rawToken);
    if (idx === -1) return;
    const tok = tokens[idx];
    const replacement = formatRichLinkToken(newMode, tok.url, tok.title);
    onChange(value.slice(0, tok.start) + replacement + value.slice(tok.end));
  };

  const removeToken = (rawToken: string) => {
    const tok = tokens.find((t) => t.raw === rawToken);
    if (!tok) return;
    const before = value.slice(0, tok.start).replace(/\n$/, '');
    const after = value.slice(tok.end).replace(/^\n/, '');
    onChange(before && after ? `${before}\n${after}` : before || after);
  };

  const handleManualSubmit = (mode: RichLinkMode) => {
    let url = manualUrl.trim();
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    if (!isSafeHttpUrl(url)) return;
    const el = textareaRef.current;
    const selStart = el?.selectionStart ?? value.length;
    const selEnd = el?.selectionEnd ?? selStart;
    insertToken(mode, {
      url,
      title: manualTitle.trim() || getSmartLinkTitle(url),
      selStart,
      selEnd,
      manual: true,
    });
    setManualUrl('');
    setManualTitle('');
    setManualOpen(false);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-2">
      {/* Compact Royal Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="inline-flex items-center rounded-xl bg-white border border-amber-300 p-0.5">
          <button
            type="button"
            onClick={() => setView('write')}
            className={`px-3 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition-all ${
              view === 'write'
                ? 'bg-indigo-950 text-amber-200 shadow-xs'
                : 'text-slate-600 hover:text-indigo-950'
            }`}
          >
            <PenLine className="w-3 h-3" /> Write
          </button>
          <button
            type="button"
            onClick={() => setView('preview')}
            className={`px-3 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition-all ${
              view === 'preview'
                ? 'bg-indigo-950 text-amber-200 shadow-xs'
                : 'text-slate-600 hover:text-indigo-950'
            }`}
          >
            <Eye className="w-3 h-3" /> Preview{tokens.length > 0 ? ` (${tokens.length})` : ''}
          </button>
        </div>

        {!readOnly && (
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline text-[10px] font-bold text-slate-500">
              Paste any link for <strong className="text-indigo-800">Bookmark · Embed · Link</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                setManualOpen((v) => !v);
                setPending(null);
              }}
              className="px-2.5 py-1 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-400 text-amber-950 text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add Link
            </button>
          </div>
        )}
      </div>

      {/* Notion-style Paste Action Bar */}
      {pending && !readOnly && (
        <div className="rounded-2xl bg-gradient-to-r from-indigo-950 via-purple-950 to-slate-900 border-2 border-amber-400 p-3 shadow-xl text-white space-y-2 shrink-0 animate-pop">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <FaviconImg url={pending.url} className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-black text-amber-200 flex items-center gap-1.5">
                  <span>Link detected</span>
                  <span className="px-1.5 py-0.2 rounded bg-white/15 text-white text-[9px] font-bold">
                    {detectProviderLabel(pending.url)}
                  </span>
                </p>
                <p className="text-[10px] font-semibold text-white/80 truncate">{pending.url}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPending(null)}
              className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              title="Cancel"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <input
            type="text"
            value={pending.title}
            onChange={(e) => setPending({ ...pending, title: e.target.value })}
            placeholder="Custom title (optional)..."
            className="w-full px-2.5 py-1.5 rounded-lg bg-white/10 border border-white/25 text-xs font-bold text-white placeholder:text-white/50 outline-none focus:border-amber-400"
          />

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => insertToken('bookmark', pending)}
              className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-indigo-950 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5" /> Bookmark Card
            </button>
            <button
              type="button"
              onClick={() => insertToken('embed', pending)}
              className="px-3 py-1.5 rounded-xl bg-violet-500 hover:bg-violet-400 text-white text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" /> Embed Preview
            </button>
            <button
              type="button"
              onClick={() => insertToken('link', pending)}
              className="px-3 py-1.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-white text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" /> Link Pill
            </button>
            <button
              type="button"
              onClick={() => insertPlainUrl(pending)}
              className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold cursor-pointer"
            >
              Plain URL
            </button>
          </div>
        </div>
      )}

      {/* Manual Add Link Form */}
      {manualOpen && !readOnly && (
        <div className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-3 space-y-2 shrink-0 animate-pop">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={manualUrl}
              onChange={(e) => setManualUrl(e.target.value)}
              placeholder="Paste URL (https://...)"
              className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-bold text-slate-800 outline-none focus:border-violet-500"
            />
            <input
              type="text"
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="Title (optional)..."
              className="px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-bold text-slate-800 outline-none focus:border-violet-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleManualSubmit('bookmark')}
              className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-indigo-950 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
            >
              <Bookmark className="w-3 h-3" /> Insert Bookmark
            </button>
            <button
              type="button"
              onClick={() => handleManualSubmit('embed')}
              className="px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
            >
              <Code2 className="w-3 h-3" /> Insert Embed
            </button>
            <button
              type="button"
              onClick={() => handleManualSubmit('link')}
              className="px-2.5 py-1 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-black inline-flex items-center gap-1 cursor-pointer"
            >
              <Link2 className="w-3 h-3" /> Insert Link
            </button>
            <button
              type="button"
              onClick={() => setManualOpen(false)}
              className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer ml-auto"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Main Editor / Preview Area */}
      {view === 'preview' ? (
        <div className="flex-1 min-h-0 overflow-y-auto care-scroll p-4 rounded-2xl bg-white border-2 border-amber-300/80 shadow-inner">
          {value.trim() ? (
            <RichNoteContent text={value} />
          ) : (
            <p className="text-sm font-semibold text-slate-400 text-center py-8">
              Nothing written yet. Switch to Write to add notes or paste links!
            </p>
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0 gap-2">
          <textarea
            ref={textareaRef}
            autoFocus={autoFocus && !readOnly}
            readOnly={readOnly}
            value={value}
            onPaste={handlePaste}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="w-full flex-1 min-h-[140px] p-4 rounded-2xl bg-white border-2 border-amber-300/80 focus:border-violet-500 text-sm sm:text-base font-semibold text-slate-800 leading-relaxed outline-none resize-none care-scroll shadow-inner"
          />

          {/* Compact Manage Strip for Inserted Links (switch Bookmark ↔ Embed ↔ Link or Remove) */}
          {tokens.length > 0 && !readOnly && (
            <div className="max-h-36 overflow-y-auto care-scroll rounded-xl bg-purple-50/70 border border-purple-200 p-2 space-y-1.5 shrink-0">
              <p className="text-[10px] font-extrabold uppercase text-indigo-900 px-1">
                Embedded Links ({tokens.length}) · Switch style or remove
              </p>
              {tokens.map((tok, i) => (
                <div
                  key={`${tok.raw}_${i}`}
                  className="flex flex-wrap items-center gap-1.5 px-2 py-1 rounded-lg bg-white border border-purple-200"
                >
                  <FaviconImg url={tok.url} className="w-3.5 h-3.5" />
                  <span className="text-[11px] font-bold text-indigo-950 truncate flex-1 min-w-[100px]">
                    {tok.title}
                  </span>
                  {(['bookmark', 'embed', 'link'] as RichLinkMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => convertTokenMode(tok.raw, m)}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase cursor-pointer border ${
                        tok.mode === m
                          ? 'bg-indigo-950 border-amber-400 text-amber-200'
                          : 'bg-slate-50 border-slate-200 text-slate-500 hover:border-indigo-400'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => removeToken(tok.raw)}
                    className="p-0.5 rounded text-rose-500 hover:bg-rose-50 cursor-pointer"
                    title="Remove link"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
