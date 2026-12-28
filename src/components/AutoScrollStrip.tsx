import React, { useEffect, useRef } from 'react';

interface AutoScrollStripProps {
  children: React.ReactNode;
  className?: string;
  speedPxPerSec?: number;
}

/**
 * Horizontal scrollable pill/tab strip that gently auto-scrolls sideways
 * ONLY when items overflow the visible width.
 * Uses a floating-point accumulator so sub-pixel steps never round down to 0
 * on 1x DPI screens (Windows Chrome/Edge).
 * Immediately pauses on mouse hover, touch, wheel, or manual drag,
 * and resumes gently after ~2.4s of inactivity.
 */
export const AutoScrollStrip: React.FC<AutoScrollStripProps> = ({
  children,
  className = '',
  speedPxPerSec = 32,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const pausedUntilRef = useRef<number>(0);
  const hoveredRef = useRef<boolean>(false);
  const directionRef = useRef<1 | -1>(1);
  const edgePauseRef = useRef<number>(0);
  const posRef = useRef<number>(0);
  const lastAppliedRef = useRef<number>(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    posRef.current = el.scrollLeft;
    lastAppliedRef.current = el.scrollLeft;
    // Brief initial pause so users can read the starting pills first
    pausedUntilRef.current = performance.now() + 900;

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(64, Math.max(0, now - lastTime)) / 1000;
      lastTime = now;

      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 4) {
        posRef.current = 0;
        lastAppliedRef.current = 0;
      } else if (
        !hoveredRef.current &&
        now >= pausedUntilRef.current &&
        now >= edgePauseRef.current
      ) {
        // Sync if user scrolled manually via scrollbar or momentum
        if (Math.abs(el.scrollLeft - lastAppliedRef.current) > 2) {
          posRef.current = el.scrollLeft;
        }
        let next = posRef.current + directionRef.current * speedPxPerSec * dt;
        if (next >= maxScroll) {
          next = maxScroll;
          directionRef.current = -1;
          edgePauseRef.current = now + 1500;
        } else if (next <= 0) {
          next = 0;
          directionRef.current = 1;
          edgePauseRef.current = now + 1500;
        }
        posRef.current = next;
        el.scrollLeft = next;
        lastAppliedRef.current = el.scrollLeft;
      } else {
        posRef.current = el.scrollLeft;
        lastAppliedRef.current = el.scrollLeft;
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [speedPxPerSec]);

  const pauseBriefly = () => {
    pausedUntilRef.current = performance.now() + 2400;
  };

  return (
    <div
      ref={ref}
      onMouseEnter={() => {
        hoveredRef.current = true;
      }}
      onMouseLeave={() => {
        hoveredRef.current = false;
        pauseBriefly();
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
