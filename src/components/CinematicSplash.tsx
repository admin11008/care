import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Volume2 } from 'lucide-react';
import { playCinemaIntroSound, type CinemaSoundHandle } from '../utils/cinemaSound';

interface CinematicSplashProps {
  onDone: () => void;
}

const SPARKS = [
  { left: '12%', top: '76%', delay: '0.1s', dur: '2.8s', size: 3 },
  { left: '22%', top: '28%', delay: '0.4s', dur: '2.5s', size: 2 },
  { left: '34%', top: '68%', delay: '0.2s', dur: '3.0s', size: 4 },
  { left: '46%', top: '18%', delay: '0.55s', dur: '2.6s', size: 2 },
  { left: '58%', top: '78%', delay: '0.15s', dur: '2.9s', size: 3 },
  { left: '68%', top: '24%', delay: '0.35s', dur: '2.7s', size: 3 },
  { left: '78%', top: '66%', delay: '0.05s', dur: '3.1s', size: 2 },
  { left: '86%', top: '34%', delay: '0.45s', dur: '2.6s', size: 4 },
  { left: '18%', top: '48%', delay: '0.6s', dur: '2.4s', size: 2 },
  { left: '82%', top: '52%', delay: '0.3s', dur: '2.8s', size: 2 },
  { left: '50%', top: '86%', delay: '0.25s', dur: '2.9s', size: 3 },
  { left: '40%', top: '14%', delay: '0.5s', dur: '2.7s', size: 2 },
];

/**
 * Pure GPU-accelerated cinematic movie-title intro with royal Web Audio sound (~3.0s, 0 kB download).
 * Plays every single time the app is opened or reopened.
 */
export const CinematicSplash: React.FC<CinematicSplashProps> = ({ onDone }) => {
  const [exiting, setExiting] = useState(false);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const [soundPlaying, setSoundPlaying] = useState(false);
  const [animKey, setAnimKey] = useState(0);
  const soundRef = useRef<CinemaSoundHandle | null>(null);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const scheduleFinish = (reduced: boolean) => {
    clearTimers();
    if (reduced) {
      timersRef.current.push(window.setTimeout(onDone, 700));
      return;
    }
    timersRef.current.push(window.setTimeout(() => setExiting(true), 2550));
    timersRef.current.push(window.setTimeout(onDone, 3100));
  };

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const handle = playCinemaIntroSound();
    soundRef.current = handle;

    let mounted = true;
    void handle.started.then((ok) => {
      if (!mounted) return;
      setSoundPlaying(ok);
      setSoundBlocked(!ok);
    });

    scheduleFinish(reduced);

    return () => {
      mounted = false;
      clearTimers();
      handle.stop();
      soundRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleEnableSound = async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const handle = soundRef.current;
    if (!handle) return;
    const ok = await handle.unlockAndPlay();
    if (ok) {
      setSoundBlocked(false);
      setSoundPlaying(true);
      setExiting(false);
      // Restart visual timeline in sync with the audio from 0.0s!
      setAnimKey((k) => k + 1);
      scheduleFinish(false);
    }
  };

  const handleOverlayTap = () => {
    if (soundBlocked) {
      void handleEnableSound();
      return;
    }
    handleSkip();
  };

  const handleSkip = () => {
    if (exiting) return;
    clearTimers();
    soundRef.current?.stop();
    setExiting(true);
    timersRef.current.push(window.setTimeout(onDone, 260));
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      key={animKey}
      role="presentation"
      onClick={handleOverlayTap}
      className={`care-cinema-overlay fixed inset-0 z-[20000] flex items-center justify-center overflow-hidden select-none ${
        exiting ? 'care-cinema-exit' : ''
      }`}
    >
      {/* Subtle cinema letterbox framing lines (top & bottom) */}
      <div className="care-cinema-bar-top pointer-events-none" />
      <div className="care-cinema-bar-bottom pointer-events-none" />

      {/* Sweeping royal golden spotlight rays */}
      <div className="care-cinema-ray care-cinema-ray-a pointer-events-none" />
      <div className="care-cinema-ray care-cinema-ray-b pointer-events-none" />

      {/* Floating golden dust motes */}
      {SPARKS.map((s, idx) => (
        <span
          key={idx}
          className="care-cinema-spark pointer-events-none"
          style={{
            left: s.left,
            top: s.top,
            width: `${s.size}px`,
            height: `${s.size}px`,
            animationDelay: s.delay,
            animationDuration: s.dur,
          }}
        />
      ))}

      {/* Center Movie Title Sequence */}
      <div className="relative z-10 flex flex-col items-center text-center px-6 max-w-xl w-full">
        {/* Horizontal gold lens flare */}
        <div className="care-cinema-flare pointer-events-none" />

        {/* Emblem / Lamb Icon */}
        <div className="care-cinema-emblem relative mb-5 sm:mb-6">
          <div className="care-cinema-aura pointer-events-none" />
          <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-[28px] p-[3px] bg-gradient-to-br from-amber-200 via-yellow-500 to-amber-700 shadow-[0_0_55px_rgba(245,198,84,0.55)]">
            <img
              src="/care-icon.svg?v=3"
              alt="Care"
              className="w-full h-full rounded-[25px] object-cover bg-indigo-950"
            />
          </div>
        </div>

        {/* Main Movie Title */}
        <h1 className="care-cinema-title font-royal text-5xl sm:text-7xl font-extrabold leading-none">
          CARE
        </h1>

        {/* Ornamental Golden Divider */}
        <div className="care-cinema-rule my-4 sm:my-5 flex items-center justify-center gap-2.5 w-full max-w-[300px]">
          <span className="h-[1.5px] flex-1 bg-gradient-to-r from-transparent via-amber-300 to-amber-200" />
          <span className="w-2 h-2 rotate-45 bg-amber-300 shadow-[0_0_12px_rgba(253,224,71,0.95)]" />
          <span className="h-[1.5px] flex-1 bg-gradient-to-l from-transparent via-amber-300 to-amber-200" />
        </div>

        {/* Tagline */}
        <p className="care-cinema-tagline text-xs sm:text-base font-bold tracking-[0.14em] uppercase text-amber-100/95">
          Feed My Lamb &amp; Take Care of My Sheep
        </p>
      </div>

      {/* Sound indicator / Autoplay unlock pill (bottom-left) */}
      {soundBlocked ? (
        <button
          type="button"
          onClick={handleEnableSound}
          className="absolute bottom-7 left-6 sm:bottom-9 sm:left-8 z-20 px-3.5 py-1.5 rounded-full bg-amber-400/25 hover:bg-amber-400/40 border border-amber-300 text-[11px] font-extrabold tracking-wider uppercase text-amber-100 flex items-center gap-1.5 cursor-pointer transition-colors animate-pulse"
        >
          <Volume2 className="w-3.5 h-3.5 text-amber-200" />
          Tap for Sound
        </button>
      ) : soundPlaying ? (
        <span className="absolute bottom-7 left-6 sm:bottom-9 sm:left-8 z-20 px-3 py-1.5 rounded-full bg-white/10 border border-amber-300/35 text-[10px] font-bold tracking-widest uppercase text-amber-100/80 flex items-center gap-1.5 pointer-events-none">
          <Volume2 className="w-3 h-3 text-amber-300" />
          Audio On
        </span>
      ) : null}

      {/* Subtle Skip Pill */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleSkip();
        }}
        className="absolute bottom-7 right-6 sm:bottom-9 sm:right-8 z-20 px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-amber-300/45 text-[11px] font-bold tracking-widest uppercase text-amber-100/85 cursor-pointer transition-colors"
      >
        Skip
      </button>
    </div>,
    document.body
  );
};
