import React, { useEffect, useRef } from 'react';

interface AutoScrollStripProps {
  children: React.ReactNode;
  className?: string;
  speedPxPerSec?: number;
}

/**
 * High-performance horizontal pill/tab strip that gently auto-scrolls sideways
 * ONLY when items actually overflow the visible width.
 * - Uses ResizeObserver to cache `maxScroll` and STOP `requestAnimationFrame`
 *   completely (0% CPU!) whenever items fit on screen or the tab is hidden.
 * - Floating-point accumulator ensures smooth motion even on 1x DPI screens.
 * - Immediately pauses on hover, touch, wheel, or manual scroll (~2.4s resume).
 */
export const AutoScrollStrip: React.FC<AutoScrollStripProps> = ({
  children,
  className = '',
  speedPxPerSec = 30,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const pausedUntilRef = useRef<number>(0);
  const hoveredRef = useRef<boolean>(false);
  const directionRef = useRef<1 | -1>(1);
  const edgePauseRef = useRef<number>(0);
  const posRef = useRef<number>(0);
  const lastAppliedRef = useRef<number>(0);
  const maxScrollRef = useRef<number>(0);
  const startLoopRef = useRef<(() => void) | null>(null);

  const pauseBriefly = () => {
    pausedUntilRef.current = performance.now() + 1800;
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let rafId = 0;
    let lastTime = 0;
    let disposed = false;

    const measure = () => {
      maxScrollRef.current = Math.max(0, el.scrollWidth - el.clientWidth);
      if (maxScrollRef.current <= 4) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        posRef.current = 0;
        lastAppliedRef.current = 0;
      } else if (!rafId && !document.hidden && !hoveredRef.current) {
        startLoop();
      }
    };

    const step = (now: number) => {
      rafId = 0;
      if (disposed || document.hidden || maxScrollRef.current <= 4) return;

      if (!lastTime) lastTime = now;
      const dt = Math.min(64, Math.max(0, now - lastTime)) / 1000;
      lastTime = now;

      const maxScroll = maxScrollRef.current;
      if (!hoveredRef.current && now >= pausedUntilRef.current && now >= edgePauseRef.current) {
        if (Math.abs(el.scrollLeft - lastAppliedRef.current) > 2) {
          posRef.current = el.scrollLeft;
        }
        let next = posRef.current + directionRef.current * speedPxPerSec * dt;
        if (next >= maxScroll) {
          next = maxScroll;
          directionRef.current = -1;
          edgePauseRef.current = now + 1600;
        } else if (next <= 0) {
          next = 0;
          directionRef.current = 1;
          edgePauseRef.current = now + 1600;
        }
        posRef.current = next;
        const intNext = Math.round(next);
        if (intNext !== lastAppliedRef.current) {
          el.scrollLeft = intNext;
          lastAppliedRef.current = el.scrollLeft;
        }
      } else {
        posRef.current = el.scrollLeft;
        lastAppliedRef.current = el.scrollLeft;
      }

      if (!hoveredRef.current) {
        rafId = requestAnimationFrame(step);
      }
    };

    const startLoop = () => {
      if (disposed || rafId || maxScrollRef.current <= 4 || document.hidden || hoveredRef.current) {
        return;
      }
      lastTime = 0;
      rafId = requestAnimationFrame(step);
    };

    startLoopRef.current = startLoop;

    posRef.current = el.scrollLeft;
    lastAppliedRef.current = el.scrollLeft;
    pausedUntilRef.current = performance.now() + 900;

    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();

    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        measure();
      }
    };
    const onWindowScroll = () => {
      pauseBriefly();
    };
    window.addEventListener('scroll', onWindowScroll, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      startLoopRef.current = null;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('scroll', onWindowScroll);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [speedPxPerSec]);

  return (
    <div
      ref={ref}
      onMouseEnter={() => {
        hoveredRef.current = true;
      }}
      onMouseLeave={() => {
        hoveredRef.current = false;
        pauseBriefly();
        startLoopRef.current?.();
      }}
      onTouchStart={pauseBriefly}
      onTouchMove={pauseBriefly}
      onWheel={pauseBriefly}
      onPointerDown={pauseBriefly}
      className={`overflow-x-auto no-scrollbar scroll-auto ${className}`}
    >
      {children}
    </div>
  );
};
