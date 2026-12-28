import React, { useEffect, useRef, useState } from 'react';

interface StickyTableScrollProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * High-performance wrapper for wide horizontal-scrolling tables:
 * 1) Always-visible sticky royal-gold horizontal scrollbar at bottom of viewport.
 * 2) Zero-thrash window-level sticky `<thead>` floating synced 1:1 with horizontal scroll.
 */
export const StickyTableScroll: React.FC<StickyTableScrollProps> = ({
  children,
  className = '',
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const proxyRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const syncingRef = useRef<'main' | 'proxy' | null>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const main = scrollerRef.current;
    if (!main) return;

    let rafId = 0;
    let lastOffset = -1;
    let cachedMaxOffset = 0;

    const updateStickyHeader = () => {
      rafId = 0;
      const thead = main.querySelector('thead') as HTMLElement | null;
      if (!thead) return;

      const top = main.getBoundingClientRect().top;
      const offset = top < 0 ? Math.min(Math.round(-top), cachedMaxOffset) : 0;
      if (offset === lastOffset) return;
      lastOffset = offset;

      if (offset > 0) {
        thead.style.position = 'relative';
        thead.style.zIndex = '35';
        thead.style.willChange = 'transform';
        thead.style.transform = `translate3d(0, ${offset}px, 0)`;
        thead.style.boxShadow = '0 8px 20px -6px rgba(21, 17, 54, 0.35)';
      } else {
        thead.style.willChange = '';
        thead.style.transform = '';
        thead.style.boxShadow = '';
      }
    };

    const scheduleHeaderUpdate = () => {
      if (!rafId) rafId = requestAnimationFrame(updateStickyHeader);
    };

    const measure = () => {
      const hasOverflow = main.scrollWidth > main.clientWidth + 2;
      setOverflows((prev) => (prev === hasOverflow ? prev : hasOverflow));
      if (innerRef.current) {
        innerRef.current.style.width = `${main.scrollWidth}px`;
      }
      const thead = main.querySelector('thead') as HTMLElement | null;
      const table = main.querySelector('table') as HTMLElement | null;
      if (thead && table) {
        cachedMaxOffset = Math.max(0, Math.round(table.offsetHeight - thead.offsetHeight));
      }
      if (proxyRef.current && Math.abs(proxyRef.current.scrollLeft - main.scrollLeft) > 1) {
        proxyRef.current.scrollLeft = main.scrollLeft;
      }
      scheduleHeaderUpdate();
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    if (main.firstElementChild) ro.observe(main.firstElementChild);

    window.addEventListener('resize', measure, { passive: true });
    window.addEventListener('scroll', scheduleHeaderUpdate, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', scheduleHeaderUpdate);
      const thead = main.querySelector('thead') as HTMLElement | null;
      if (thead) {
        thead.style.transform = '';
        thead.style.boxShadow = '';
      }
    };
  }, []);

  const handleMainScroll = () => {
    const main = scrollerRef.current;
    const proxy = proxyRef.current;
    if (!main || !proxy || syncingRef.current === 'proxy') return;
    syncingRef.current = 'main';
    proxy.scrollLeft = main.scrollLeft;
    requestAnimationFrame(() => {
      syncingRef.current = null;
    });
  };

  const handleProxyScroll = () => {
    const main = scrollerRef.current;
    const proxy = proxyRef.current;
    if (!main || !proxy || syncingRef.current === 'main') return;
    syncingRef.current = 'proxy';
    main.scrollLeft = proxy.scrollLeft;
    requestAnimationFrame(() => {
      syncingRef.current = null;
    });
  };

  return (
    <div className="relative">
      <div
        ref={scrollerRef}
        onScroll={handleMainScroll}
        className={`overflow-x-auto care-scroll ${className}`}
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
          onScroll={handleProxyScroll}
          className="overflow-x-auto care-scroll care-sticky-hbar py-1 px-1"
          aria-label="Horizontal table scrollbar"
        >
          <div ref={innerRef} style={{ height: '1px' }} />
        </div>
      </div>
    </div>
  );
};
