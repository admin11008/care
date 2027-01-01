export type RichLinkMode = 'bookmark' | 'embed' | 'link';

export interface RichLinkToken {
  raw: string;
  mode: RichLinkMode;
  url: string;
  title: string;
  start: number;
  end: number;
}

export type RichNotePart =
  | { type: 'text'; content: string }
  | { type: 'url'; url: string }
  | { type: 'token'; mode: RichLinkMode; url: string; title: string; raw: string };

const TOKEN_RE = /\[\[(bookmark|embed|link)\|([^\]|]+)(?:\|([^\]]*))?\]\]/g;
const RAW_URL_RE = /(https?:\/\/[^\s<>\]"']+)/gi;

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function extractHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

export function getFaviconUrl(url: string): string {
  const host = extractHostname(url);
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
}

export function getSmartLinkTitle(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./i, '');
    if (host.includes('youtube.com') || host === 'youtu.be') return 'YouTube Video';
    if (host.includes('vimeo.com')) return 'Vimeo Video';
    if (host.includes('docs.google.com')) {
      if (u.pathname.includes('/document/')) return 'Google Doc';
      if (u.pathname.includes('/spreadsheets/')) return 'Google Sheet';
      if (u.pathname.includes('/presentation/')) return 'Google Slides';
      if (u.pathname.includes('/forms/')) return 'Google Form';
      return 'Google Docs';
    }
    if (host.includes('drive.google.com')) return 'Google Drive File';
    if (host.includes('maps.google.') || host === 'maps.app.goo.gl' || (host.includes('google.') && u.pathname.startsWith('/maps'))) {
      return 'Google Maps Location';
    }
    if (host.includes('spotify.com')) return 'Spotify';
    if (host.includes('loom.com')) return 'Loom Video';
    if (host.includes('figma.com')) return 'Figma Design';
    const seg = u.pathname.split('/').filter(Boolean).pop();
    if (seg && seg.length <= 42) {
      return decodeURIComponent(seg).replace(/[-_]+/g, ' ').replace(/\.(html?|php|aspx)$/i, '');
    }
    return host;
  } catch {
    return url;
  }
}

export function detectProviderLabel(url: string): string {
  const host = extractHostname(url).toLowerCase();
  if (host.includes('youtube.com') || host === 'youtu.be') return 'YouTube';
  if (host.includes('vimeo.com')) return 'Vimeo';
  if (host.includes('drive.google.com')) return 'Google Drive';
  if (host.includes('docs.google.com')) return 'Google Docs';
  if (host.includes('maps.google.') || host === 'maps.app.goo.gl') return 'Google Maps';
  if (host.includes('spotify.com')) return 'Spotify';
  if (host.includes('loom.com')) return 'Loom';
  if (host.includes('figma.com')) return 'Figma';
  if (host.includes('instagram.com')) return 'Instagram';
  if (host.includes('facebook.com')) return 'Facebook';
  if (host.includes('whatsapp.com') || host === 'wa.me') return 'WhatsApp';
  if (host.includes('t.me') || host.includes('telegram.')) return 'Telegram';
  return host || 'Web Link';
}

/**
 * Converts popular share URLs into safe, responsive embed URLs.
 * Returns null if the URL should fall back to a rich Bookmark preview.
 */
export function resolveEmbedUrl(rawUrl: string): { embedUrl: string; kind: 'video' | 'doc' | 'map' | 'audio' | 'web'; provider: string } | null {
  if (!isSafeHttpUrl(rawUrl)) return null;
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.replace(/^www\./i, '').toLowerCase();

    // YouTube (watch, shorts, live, youtu.be, embed)
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      if (id) return { embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(id)}`, kind: 'video', provider: 'YouTube' };
    }
    if (host.includes('youtube.com')) {
      if (u.pathname.startsWith('/embed/')) {
        return { embedUrl: u.toString(), kind: 'video', provider: 'YouTube' };
      }
      const v = u.searchParams.get('v');
      if (v) return { embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(v)}`, kind: 'video', provider: 'YouTube' };
      const shortsMatch = u.pathname.match(/^\/(?:shorts|live)\/([^/?#]+)/);
      if (shortsMatch?.[1]) {
        return { embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(shortsMatch[1])}`, kind: 'video', provider: 'YouTube' };
      }
    }

    // Vimeo
    if (host === 'vimeo.com') {
      const m = u.pathname.match(/\/(\d+)/);
      if (m?.[1]) return { embedUrl: `https://player.vimeo.com/video/${m[1]}`, kind: 'video', provider: 'Vimeo' };
    }

    // Loom
    if (host.includes('loom.com')) {
      const m = u.pathname.match(/\/(?:share|embed)\/([a-zA-Z0-9]+)/);
      if (m?.[1]) return { embedUrl: `https://www.loom.com/embed/${m[1]}`, kind: 'video', provider: 'Loom' };
    }

    // Google Drive file preview
    if (host === 'drive.google.com') {
      const m = u.pathname.match(/\/file\/d\/([^/]+)/);
      if (m?.[1]) {
        return { embedUrl: `https://drive.google.com/file/d/${encodeURIComponent(m[1])}/preview`, kind: 'doc', provider: 'Google Drive' };
      }
    }

    // Google Docs / Sheets / Slides / Forms
    if (host === 'docs.google.com') {
      if (u.pathname.includes('/forms/')) {
        const clean = u.toString().replace(/\/viewform.*$/, '/viewform?embedded=true');
        return { embedUrl: clean, kind: 'doc', provider: 'Google Form' };
      }
      const base = `${u.origin}${u.pathname.replace(/\/(edit|view).*$/, '/preview')}`;
      return { embedUrl: base, kind: 'doc', provider: 'Google Docs' };
    }

    // Google Maps (embed or coordinates)
    if (host.includes('google.') && u.pathname.includes('/maps/embed')) {
      return { embedUrl: u.toString(), kind: 'map', provider: 'Google Maps' };
    }
    if ((host.includes('google.') && u.pathname.startsWith('/maps')) || host === 'maps.google.com') {
      const q = u.searchParams.get('q') || u.searchParams.get('query');
      if (q) {
        return { embedUrl: `https://maps.google.com/maps?q=${encodeURIComponent(q)}&output=embed`, kind: 'map', provider: 'Google Maps' };
      }
      const coord = u.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
      if (coord) {
        return { embedUrl: `https://maps.google.com/maps?q=${coord[1]},${coord[2]}&output=embed`, kind: 'map', provider: 'Google Maps' };
      }
    }

    // Spotify
    if (host === 'open.spotify.com' && !u.pathname.startsWith('/embed/')) {
      return { embedUrl: `https://open.spotify.com/embed${u.pathname}`, kind: 'audio', provider: 'Spotify' };
    }

    // Figma
    if (host.includes('figma.com')) {
      return {
        embedUrl: `https://www.figma.com/embed?embed_host=care&url=${encodeURIComponent(u.toString())}`,
        kind: 'web',
        provider: 'Figma',
      };
    }

    // Generic HTTPS iframe fallback (sites with X-Frame-Options may block embedding; UI also shows Open link!)
    return { embedUrl: u.toString(), kind: 'web', provider: detectProviderLabel(u.toString()) };
  } catch {
    return null;
  }
}

export function formatRichLinkToken(mode: RichLinkMode, url: string, title?: string): string {
  const safeUrl = url.trim().replace(/[|\]]/g, '');
  const cleanTitle = (title || getSmartLinkTitle(safeUrl)).trim().replace(/[|\]]/g, '');
  return `[[${mode}|${safeUrl}|${cleanTitle}]]`;
}

export function parseRichNoteTokens(text: string): RichLinkToken[] {
  const tokens: RichLinkToken[] = [];
  if (!text) return tokens;
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(text)) !== null) {
    const mode = m[1] as RichLinkMode;
    const url = (m[2] || '').trim();
    if (!isSafeHttpUrl(url)) continue;
    const title = (m[3] || '').trim() || getSmartLinkTitle(url);
    tokens.push({
      raw: m[0],
      mode,
      url,
      title,
      start: m.index,
      end: m.index + m[0].length,
    });
  }
  return tokens;
}

export function splitRichNote(text: string): RichNotePart[] {
  const parts: RichNotePart[] = [];
  if (!text) return parts;

  const pushPlainWithUrls = (chunk: string) => {
    if (!chunk) return;
    let last = 0;
    RAW_URL_RE.lastIndex = 0;
    let um: RegExpExecArray | null;
    while ((um = RAW_URL_RE.exec(chunk)) !== null) {
      if (um.index > last) {
        parts.push({ type: 'text', content: chunk.slice(last, um.index) });
      }
      const rawUrl = um[1].replace(/[.,;:!?)]+$/, '');
      const trailing = um[1].slice(rawUrl.length);
      if (isSafeHttpUrl(rawUrl)) {
        parts.push({ type: 'url', url: rawUrl });
      } else {
        parts.push({ type: 'text', content: rawUrl });
      }
      if (trailing) parts.push({ type: 'text', content: trailing });
      last = um.index + um[0].length;
    }
    if (last < chunk.length) {
      parts.push({ type: 'text', content: chunk.slice(last) });
    }
  };

  let cursor = 0;
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(text)) !== null) {
    if (m.index > cursor) {
      pushPlainWithUrls(text.slice(cursor, m.index));
    }
    const mode = m[1] as RichLinkMode;
    const url = (m[2] || '').trim();
    if (isSafeHttpUrl(url)) {
      parts.push({
        type: 'token',
        mode,
        url,
        title: (m[3] || '').trim() || getSmartLinkTitle(url),
        raw: m[0],
      });
    } else {
      pushPlainWithUrls(m[0]);
    }
    cursor = m.index + m[0].length;
  }
  if (cursor < text.length) {
    pushPlainWithUrls(text.slice(cursor));
  }
  return parts;
}

/**
 * Produces a clean human-readable snippet for compact table cells
 * (hides raw `[[bookmark|...]]` tokens and counts embeds/bookmarks).
 */
export function summarizeRichNote(text: string): {
  previewText: string;
  embedCount: number;
  bookmarkCount: number;
  linkCount: number;
} {
  if (!text) return { previewText: '', embedCount: 0, bookmarkCount: 0, linkCount: 0 };
  let embedCount = 0;
  let bookmarkCount = 0;
  let linkCount = 0;
  const cleaned = text
    .replace(TOKEN_RE, (_m, mode: string, _url: string, title?: string) => {
      if (mode === 'embed') embedCount += 1;
      else if (mode === 'bookmark') bookmarkCount += 1;
      else linkCount += 1;
      return title ? ` ${title} ` : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
  return { previewText: cleaned, embedCount, bookmarkCount, linkCount };
}
