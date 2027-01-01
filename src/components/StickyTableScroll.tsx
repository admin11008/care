import React, { useEffect, useRef, useState } from 'react';

interface StickyTableScrollProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * High-performance wrapper for wide horizontal-scrolling tables:
 * 1) Always-visible sticky native horizontal scrollbar at bottom of viewport.
 * 2) Zero-thrash window-level sticky `<thead>` floating synced 1:1 with horizontal scroll.
 */
export const StickyTableScroll: React.FC<StickyTableScrollProps> = ({
  children,
  className = '',
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const proxyRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const main = scrollerRef.current;
    const proxy = proxyRef.current;
    if (!main) return;

    // Cached DOM refs & metrics (avoids querying DOM on every scroll frame!)
    let cachedThead: HTMLElement | null = main.querySelector('thead');
    let cachedTable: HTMLElement | null = main.querySelector('table');
    let cachedMaxOffset = 0;
    let headerOffsetApplied = false;
    let lastOffset = -1;
    let vRafId = 0;

    // One-way owner-locked horizontal scroll sync (eliminates ping-pong stutter!)
    let activeOwner: 'main' | 'proxy' | null = null;
    let ownerResetTimer = 0;
    let hRafId = 0;
    let pendingFrom: 'main' | 'proxy' | null = null;
    let lastMainTarget = -1;
    let lastProxyTarget = -1;

    const refreshRefs = () => {
      cachedThead = main.querySelector('thead');
      cachedTable = main.querySelector('table');
      if (cachedThead && cachedTable) {
        cachedMaxOffset = Math.max(0, Math.round(cachedTable.offsetHeight - cachedThead.offsetHeight));
      } else {
        cachedMaxOffset = 0;
      }
    };

    const updateStickyHeader = () => {
      vRafId = 0;
      if (!cachedThead) return;

      const top = main.getBoundingClientRect().top;
      const offset = top < 0 ? Math.min(Math.round(-top), cachedMaxOffset) : 0;
      if (offset === lastOffset) return;
      lastOffset = offset;

      if (offset > 0) {
        if (!headerOffsetApplied) {
          headerOffsetApplied = true;
          cachedThead.style.position = 'relative';
          cachedThead.style.zIndex = '35';
          cachedThead.style.boxShadow = '0 4px 10px -2px rgba(21, 17, 54, 0.28)';
        }
        cachedThead.style.transform = `translateY(${offset}px)`;
      } else if (headerOffsetApplied) {
        headerOffsetApplied = false;
        cachedThead.style.transform = '';
        cachedThead.style.boxShadow = '';
      }
    };

    const scheduleHeaderUpdate = () => {
      if (!vRafId) vRafId = requestAnimationFrame(updateStickyHeader);
    };

    const clearOwnerSoon = () => {
      if (ownerResetTimer) window.clearTimeout(ownerResetTimer);
      ownerResetTimer = window.setTimeout(() => {
        activeOwner = null;
        ownerResetTimer = 0;
      }, 180);
    };

    const setOwner = (who: 'main' | 'proxy') => {
      activeOwner = who;
      clearOwnerSoon();
    };

    const flushHorizontalSync = () => {
      hRafId = 0;
      if (!proxy) return;
      const from = pendingFrom;
      pendingFrom = null;
      if (from === 'main' && activeOwner !== 'proxy') {
        const x = main.scrollLeft;
        if (Math.abs(proxy.scrollLeft - x) >= 1) {
          lastProxyTarget = x;
          proxy.scrollLeft = x;
        }
      } else if (from === 'proxy' && activeOwner !== 'main') {
        const x = proxy.scrollLeft;
        if (Math.abs(main.scrollLeft - x) >= 1) {
          lastMainTarget = x;
          main.scrollLeft = x;
        }
      }
    };

    const onMainScroll = () => {
      if (!proxy) return;
      // Ignore echo triggered by syncing from proxy
      if (activeOwner === 'proxy') return;
      if (lastMainTarget >= 0 && Math.abs(main.scrollLeft - lastMainTarget) < 1.5) {
        lastMainTarget = -1;
        return;
      }
      lastMainTarget = -1;
      activeOwner = 'main';
      clearOwnerSoon();
      pendingFrom = 'main';
      if (!hRafId) hRafId = requestAnimationFrame(flushHorizontalSync);
    };

    const onProxyScroll = () => {
      if (!proxy) return;
      // Ignore echo triggered by syncing from main
      if (activeOwner === 'main') return;
      if (lastProxyTarget >= 0 && Math.abs(proxy.scrollLeft - lastProxyTarget) < 1.5) {
        lastProxyTarget = -1;
        return;
      }
      lastProxyTarget = -1;
      activeOwner = 'proxy';
      clearOwnerSoon();
      pendingFrom = 'proxy';
      if (!hRafId) hRafId = requestAnimationFrame(flushHorizontalSync);
    };

    const onMainInteract = () => setOwner('main');
    const onProxyInteract = () => setOwner('proxy');

    const measure = () => {
      const hasOverflow = main.scrollWidth > main.clientWidth + 2;
      setOverflows((prev) => (prev === hasOverflow ? prev : hasOverflow));
      if (innerRef.current) {
        innerRef.current.style.width = `${main.scrollWidth}px`;
      }
      refreshRefs();
      if (proxy && Math.abs(proxy.scrollLeft - main.scrollLeft) >= 1) {
        lastProxyTarget = main.scrollLeft;
        proxy.scrollLeft = main.scrollLeft;
      }
      scheduleHeaderUpdate();
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    if (main.firstElementChild) ro.observe(main.firstElementChild);

    main.addEventListener('scroll', onMainScroll, { passive: true });
    main.addEventListener('pointerdown', onMainInteract, { passive: true });
    main.addEventListener('touchstart', onMainInteract, { passive: true });
    main.addEventListener('wheel', onMainInteract, { passive: true });

    if (proxy) {
      proxy.addEventListener('scroll', onProxyScroll, { passive: true });
      proxy.addEventListener('pointerdown', onProxyInteract, { passive: true });
      proxy.addEventListener('touchstart', onProxyInteract, { passive: true });
      proxy.addEventListener('wheel', onProxyInteract, { passive: true });
    }

    window.addEventListener('resize', measure, { passive: true });
    window.addEventListener('scroll', scheduleHeaderUpdate, { passive: true });

    return () => {
      if (vRafId) cancelAnimationFrame(vRafId);
      if (hRafId) cancelAnimationFrame(hRafId);
      if (ownerResetTimer) window.clearTimeout(ownerResetTimer);
      ro.disconnect();
      main.removeEventListener('scroll', onMainScroll);
      main.removeEventListener('pointerdown', onMainInteract);
      main.removeEventListener('touchstart', onMainInteract);
      main.removeEventListener('wheel', onMainInteract);
      if (proxy) {
        proxy.removeEventListener('scroll', onProxyScroll);
        proxy.removeEventListener('pointerdown', onProxyInteract);
        proxy.removeEventListener('touchstart', onProxyInteract);
        proxy.removeEventListener('wheel', onProxyInteract);
      }
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', scheduleHeaderUpdate);
      if (cachedThead) {
        cachedThead.style.transform = '';
        cachedThead.style.boxShadow = '';
        cachedThead.style.willChange = '';
      }
    };
  }, []);

  return (
    <div className="relative">
      {overflows && (
        <div className="md:hidden px-2.5 py-1 bg-indigo-50/90 border-b border-indigo-200 flex items-center justify-between text-[10px] font-extrabold text-indigo-900">
          <span>← Swipe table sideways to see all columns →</span>
        </div>
      )}
      <div
        ref={scrollerRef}
        className={`overflow-x-auto care-table-scroller ${className}`}
      >
        {children}
      </div>

      <div
        className={`sticky bottom-[68px] lg:bottom-0 z-30 ${
          overflows ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none h-0 overflow-hidden'
        }`}
      >
        <div
          ref={proxyRef}
          className="overflow-x-auto care-table-scroller care-sticky-hbar"
          aria-label="Horizontal table scrollbar"
        >
          <div ref={innerRef} style={{ height: '1px' }} />
        </div>
      </div>
    </div>
  );
};
