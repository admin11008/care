import React, { useEffect, useRef } from 'react';

interface AutoScrollStripProps {
  children: React.ReactNode;
  className?: string;
  speedPxPerSec?: number;
}

/**
 * Horizontal scrollable pill/tab strip that gently auto-scrolls left
 * ONLY when items overflow the visible width.
 * Immediately pauses on mouse hover, touch, wheel, or manual scroll,
 * and resumes gently after ~2.5s of inactivity.
 */
export const AutoScrollStrip: React.FC<AutoScrollStripProps> = ({
  children,
  className = '',
  speedPxPerSec = 26,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const pausedUntilRef = useRef<number>(0);
  const hoveredRef = useRef<boolean>(false);
  const directionRef = useRef<1 | -1>(1);
  const edgePauseRef = useRef<number>(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(64, now - lastTime) / 1000;
      lastTime = now;

      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll > 6 && !hoveredRef.current && now >= pausedUntilRef.current && now >= edgePauseRef.current) {
        const next = el.scrollLeft + directionRef.current * speedPxPerSec * dt;
        if (next >= maxScroll - 1) {
          el.scrollLeft = maxScroll;
          directionRef.current = -1;
          edgePauseRef.current = now + 1800;
        } else if (next <= 0) {
          el.scrollLeft = 0;
          directionRef.current = 1;
          edgePauseRef.current = now + 1800;
        } else {
          el.scrollLeft = next;
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [speedPxPerSec]);

  const pauseBriefly = () => {
    pausedUntilRef.current = performance.now() + 2600;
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
