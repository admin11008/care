import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ShieldAlert } from 'lucide-react';

interface PrivacyShieldProps {
  enabled: boolean;
  isAdmin: boolean;
  userEmail?: string;
}

/**
 * Protects Care content from downloads, right-click/long-press saves,
 * drag-save, print/PDF, DevTools shortcuts, and app-switcher/PrintScreen captures
 * for ALL non-admin users, plus renders a subtle non-blocking SVG email watermark.
 * Admins remain 100% unrestricted.
 */
export const PrivacyShield: React.FC<PrivacyShieldProps> = ({ enabled, isAdmin, userEmail }) => {
  const [blackout, setBlackout] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const active = enabled && !isAdmin;

  useEffect(() => {
    const root = document.documentElement;
    if (!active) {
      root.classList.remove('care-protected', 'care-no-print');
      setBlackout(false);
      return;
    }

    root.classList.add('care-protected', 'care-no-print');

    let noticeTimer: number | null = null;
    let printTimer: number | null = null;
    const flashNotice = (msg: string) => {
      setNotice(msg);
      if (noticeTimer) window.clearTimeout(noticeTimer);
      noticeTimer = window.setTimeout(() => setNotice(null), 2200);
    };

    const onContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      // Allow normal context menu only inside editable text inputs
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      e.preventDefault();
      flashNotice('Download & Right-click are restricted to Admin only.');
    };

    const onDragStart = (e: DragEvent) => {
      e.preventDefault();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;

      // Block PrintScreen key
      if (e.key === 'PrintScreen' || e.code === 'PrintScreen') {
        e.preventDefault();
        setBlackout(true);
        try {
          navigator.clipboard?.writeText('');
        } catch {}
        flashNotice('Screenshots are restricted to Admin only.');
        if (printTimer) window.clearTimeout(printTimer);
        printTimer = window.setTimeout(() => setBlackout(false), 1800);
        return;
      }

      // Block Save (Ctrl+S), Print (Ctrl+P), View Source (Ctrl+U), DevTools (F12, Ctrl+Shift+I/J/C)
      if (
        (ctrl && (key === 's' || key === 'p' || key === 'u')) ||
        e.key === 'F12' ||
        (ctrl && e.shiftKey && (key === 'i' || key === 'j' || key === 'c'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (key === 'p' || key === 's') {
          setBlackout(true);
          if (printTimer) window.clearTimeout(printTimer);
          printTimer = window.setTimeout(() => setBlackout(false), 1200);
        }
        flashNotice('Download / Print is restricted to Admin only.');
      }
    };

    const onCopy = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      e.preventDefault();
      flashNotice('Copying content is restricted to Admin only.');
    };

    const onBlur = () => {
      setBlackout(true);
    };
    const onFocus = () => {
      setBlackout(false);
    };
    const onVisibility = () => {
      setBlackout(document.hidden);
    };
    const onBeforePrint = () => {
      setBlackout(true);
    };
    const onAfterPrint = () => {
      setBlackout(false);
    };

    document.addEventListener('contextmenu', onContextMenu, true);
    document.addEventListener('dragstart', onDragStart, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('copy', onCopy, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);

    return () => {
      root.classList.remove('care-protected', 'care-no-print');
      if (noticeTimer) window.clearTimeout(noticeTimer);
      if (printTimer) window.clearTimeout(printTimer);
      document.removeEventListener('contextmenu', onContextMenu, true);
      document.removeEventListener('dragstart', onDragStart, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('copy', onCopy, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeprint', onBeforePrint);
      window.removeEventListener('afterprint', onAfterPrint);
    };
  }, [active]);

  if (!active) return null;

  // Non-blocking tiled SVG email watermark (zero interference with clicks or scrolling)
  const safeWatermarkText = String(userEmail || 'PROTECTED')
    .replace(/[<>&"']/g, '')
    .slice(0, 48);
  const watermarkSvg = encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="280" height="160">` +
      `<text x="16" y="90" transform="rotate(-24 140 80)" fill="#4c1d95" fill-opacity="0.06" ` +
      `font-family="system-ui,sans-serif" font-size="13" font-weight="700">${safeWatermarkText}</text>` +
      `</svg>`
  );

  return createPortal(
    <>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-[9000] pointer-events-none select-none"
        style={{
          backgroundImage: `url("data:image/svg+xml,${watermarkSvg}")`,
          backgroundRepeat: 'repeat',
        }}
      />
      {blackout && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[20000] bg-black flex items-center justify-center p-6 select-none"
          onClick={() => setBlackout(false)}
        >
          <div className="text-center text-white/40 space-y-2">
            <ShieldAlert className="w-8 h-8 mx-auto text-white/30" />
            <p className="text-xs font-bold tracking-widest uppercase">Protected · Admin Only</p>
          </div>
        </div>
      )}

      {notice && !blackout && (
        <div className="fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-[19000] px-4 py-2 rounded-2xl bg-black/95 border border-amber-400 text-amber-100 text-xs font-extrabold shadow-2xl flex items-center gap-2 whitespace-nowrap pointer-events-none">
          <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          {notice}
        </div>
      )}
    </>,
    document.body
  );
};
