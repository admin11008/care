import React, { useEffect, useRef, useState } from 'react';

interface StickyTableScrollProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Wraps any wide horizontal-scrolling table and adds an ALWAYS-VISIBLE
 * sticky royal-gold horizontal scrollbar pinned to the bottom of the viewport
 * whenever the table overflows horizontally — so users can scroll left/right
 * immediately even while viewing the top rows of a tall table!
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

    const measure = () => {
      const hasOverflow = main.scrollWidth > main.clientWidth + 2;
      setOverflows(hasOverflow);
      if (innerRef.current) {
        innerRef.current.style.width = `${main.scrollWidth}px`;
      }
      if (proxyRef.current && Math.abs(proxyRef.current.scrollLeft - main.scrollLeft) > 1) {
        proxyRef.current.scrollLeft = main.scrollLeft;
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    if (main.firstElementChild) ro.observe(main.firstElementChild);

    const mo = new MutationObserver(measure);
    mo.observe(main, { childList: true, subtree: true });

    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener('resize', measure);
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

      {/* Always-visible Sticky Bottom Horizontal Scrollbar */}
      <div
        className={`sticky bottom-[68px] lg:bottom-0 z-30 transition-opacity ${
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
