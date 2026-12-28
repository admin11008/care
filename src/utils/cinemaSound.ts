/**
 * Zero-download Web Audio API cinematic royal movie-title soundscape (~2.9s).
 * Combines:
 *  - Deep warm sub-bass & fifth drone swell (D2 + A2)
 *  - Golden shimmer whoosh synced to the lens-flare sweep
 *  - Majestic royal D-major chord hit + crystalline bell chimes (D4–F#4–A4–D5–A5)
 *  - Smooth exponential fade-out with zero clicks or pops
 */

export interface CinemaSoundHandle {
  /** Resolves to `true` if audio started immediately, `false` if browser autoplay blocked it. */
  started: Promise<boolean>;
  /** Unlocks and replays the sound from a user gesture (tap/click). */
  unlockAndPlay: () => Promise<boolean>;
  /** Gracefully fades out and closes the audio context. */
  stop: () => void;
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

function scheduleScore(ctx: AudioContext, master: GainNode): void {
  const now = ctx.currentTime + 0.02;

  // Reset master gain cleanly
  master.gain.cancelScheduledValues(now);
  master.gain.setValueAtTime(0.0001, now);
  master.gain.linearRampToValueAtTime(0.9, now + 0.08);
  master.gain.setValueAtTime(0.9, now + 2.2);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 3.05);

  // Soft lowpass bus for warm cinema theater polish
  const busFilter = ctx.createBiquadFilter();
  busFilter.type = 'lowpass';
  busFilter.frequency.setValueAtTime(260, now);
  busFilter.frequency.exponentialRampToValueAtTime(3400, now + 1.05);
  busFilter.frequency.exponentialRampToValueAtTime(1400, now + 2.95);
  busFilter.Q.value = 0.7;
  busFilter.connect(master);

  // 1. Deep Velvet Bass Swell (D2 + A2)
  const bassNotes = [73.42, 110.0, 146.83];
  bassNotes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = i === 0 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq * 0.992, now);
    osc.frequency.exponentialRampToValueAtTime(freq, now + 0.65);

    const peak = i === 0 ? 0.28 : i === 1 ? 0.14 : 0.11;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + 0.75);
    g.gain.setValueAtTime(peak * 0.85, now + 1.65);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.95);

    osc.connect(g);
    g.connect(busFilter);
    osc.start(now);
    osc.stop(now + 3.0);
  });

  // 2. Golden Lens-Flare Noise Whoosh (0.15s -> 1.35s)
  try {
    const dur = 1.45;
    const sampleCount = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < sampleCount; i++) {
      // Soft pink-ish noise
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 2.4;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(180, now + 0.1);
    filter.frequency.exponentialRampToValueAtTime(2200, now + 0.85);
    filter.frequency.exponentialRampToValueAtTime(600, now + 1.4);
    filter.Q.value = 1.6;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now + 0.1);
    g.gain.exponentialRampToValueAtTime(0.22, now + 0.78);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.48);

    noise.connect(filter);
    filter.connect(g);
    g.connect(master);
    noise.start(now + 0.1);
    noise.stop(now + 1.5);
  } catch {
    // Ignore buffer issues on restricted devices
  }

  // 3. Royal Brass/String Chord Hit at CARE Title Reveal (~0.68s) — D major add9
  const chordStart = now + 0.65;
  const chordFreqs = [
    { f: 293.66, p: 0.10, detune: -5 }, // D4
    { f: 293.66, p: 0.09, detune: 5 },  // D4 chorus
    { f: 369.99, p: 0.08, detune: -3 }, // F#4
    { f: 440.0, p: 0.09, detune: 4 },   // A4
    { f: 587.33, p: 0.07, detune: -2 }, // D5
    { f: 659.25, p: 0.045, detune: 2 }, // E5 royal shimmer
  ];
  chordFreqs.forEach(({ f, p, detune }) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(f, chordStart);
    osc.detune.setValueAtTime(detune, chordStart);

    const oscFilter = ctx.createBiquadFilter();
    oscFilter.type = 'lowpass';
    oscFilter.frequency.setValueAtTime(900, chordStart);
    oscFilter.frequency.exponentialRampToValueAtTime(2800, chordStart + 0.35);
    oscFilter.frequency.exponentialRampToValueAtTime(1100, chordStart + 2.0);

    g.gain.setValueAtTime(0.0001, chordStart);
    g.gain.exponentialRampToValueAtTime(p, chordStart + 0.28);
    g.gain.setValueAtTime(p * 0.72, chordStart + 1.15);
    g.gain.exponentialRampToValueAtTime(0.0001, chordStart + 2.25);

    osc.connect(oscFilter);
    oscFilter.connect(g);
    g.connect(busFilter);
    osc.start(chordStart);
    osc.stop(chordStart + 2.3);
  });

  // 4. Sparkling Golden Bell Chimes synced with divider & tagline
  const chimes = [
    { t: 0.78, f: 587.33, p: 0.14 },  // D5
    { t: 1.05, f: 880.0, p: 0.12 },   // A5
    { t: 1.28, f: 1174.66, p: 0.10 }, // D6
    { t: 1.50, f: 1479.98, p: 0.075 },// F#6
  ];
  chimes.forEach(({ t, f, p }) => {
    const start = now + t;
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const g = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, start);
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(f * 2.0, start);

    const hGain = ctx.createGain();
    hGain.gain.value = 0.22;

    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(p, start + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, start + 1.25);

    osc.connect(g);
    harmonic.connect(hGain);
    hGain.connect(g);
    g.connect(master);

    osc.start(start);
    harmonic.start(start);
    osc.stop(start + 1.3);
    harmonic.stop(start + 1.3);
  });
}

export function playCinemaIntroSound(): CinemaSoundHandle {
  const Ctor = getAudioContextCtor();
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let closed = false;
  let scheduled = false;

  const ensureCtx = () => {
    if (!Ctor || closed) return null;
    if (!ctx) {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = 0.0001;
      master.connect(ctx.destination);
    }
    return ctx;
  };

  const triggerPlay = async (): Promise<boolean> => {
    const c = ensureCtx();
    if (!c || !master || closed) return false;
    try {
      if (c.state === 'suspended') {
        await Promise.race([
          c.resume(),
          new Promise<void>((resolve) => window.setTimeout(resolve, 180)),
        ]);
      }
      if (c.state === 'running' && !scheduled && !closed) {
        scheduled = true;
        scheduleScore(c, master);
        return true;
      }
      return c.state === 'running';
    } catch {
      return false;
    }
  };

  const started = triggerPlay();

  return {
    started,
    unlockAndPlay: async () => {
      if (closed) return false;
      const c = ensureCtx();
      if (!c || !master) return false;
      try {
        await c.resume();
        if (c.state === 'running' && !closed) {
          scheduled = true;
          scheduleScore(c, master);
          return true;
        }
      } catch {}
      return false;
    },
    stop: () => {
      if (closed) return;
      closed = true;
      if (ctx && master) {
        try {
          const t = ctx.currentTime;
          master.gain.cancelScheduledValues(t);
          master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), t);
          master.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
          const toClose = ctx;
          window.setTimeout(() => {
            toClose.close().catch(() => {});
          }, 220);
        } catch {
          ctx.close().catch(() => {});
        }
      }
      ctx = null;
      master = null;
    },
  };
}
