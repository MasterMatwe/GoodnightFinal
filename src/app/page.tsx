"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

// Lazy-load animation components to reduce initial JS bundle
const ShootingStars = dynamic(() => import("./components/ShootingStars"), { ssr: false });
const TwinklingStars = dynamic(() => import("./components/TwinklingStars"), { ssr: false });

export default function Home() {
  // Rain sound state
  const [rainOn, setRainOn] = useState(false);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const nodesRef = useRef<{ noise?: AudioWorkletNode | ScriptProcessorNode | null; filter?: BiquadFilterNode | null; gain?: GainNode | null }>({});
  // Rain music state
  const [rainMusicOn, setRainMusicOn] = useState(false);
  const musicRef = useRef<{ intervalId?: number | null; gain?: GainNode | null; delay?: DelayNode | null; feedback?: GainNode | null; filter?: BiquadFilterNode | null }>({});
  // Prewarm flags for audio worklet
  const workletReadyRef = useRef<boolean>(false);
  const workletUrlRef = useRef<string | null>(null);
  const interactedRef = useRef<boolean>(false);

  // Helper: schedule heavy work after next paint
  const scheduleAfterPaint = (fn: () => void) => {
    requestAnimationFrame(() => { setTimeout(fn, 0); });
  };

  // UI controls state
  const [pausedAnims, setPausedAnims] = useState(false);
  const [audioPaused, setAudioPaused] = useState(false);
  const [volume, setVolume] = useState(1);
  const [sleepMin, setSleepMin] = useState<number>(0);
  const sleepToRef = useRef<number | null>(null);

  // Adaptive star counts by screen size for performance
  const [starCounts, setStarCounts] = useState<{ twinkle: number; shooting: number }>({ twinkle: 96, shooting: 9 });
  useEffect(() => {
    const update = () => {
      const w = window.innerWidth;
      if (w < 640) setStarCounts({ twinkle: 56, shooting: 7 });
      else if (w < 1024) setStarCounts({ twinkle: 96, shooting: 9 });
      else setStarCounts({ twinkle: 144, shooting: 11 });
    };
    let t: number | null = null;
    const onResize = () => {
      if (t) window.clearTimeout(t);
      t = window.setTimeout(() => { update(); t = null; }, 120);
    };
    update();
    window.addEventListener("resize", onResize);
    return () => { window.removeEventListener("resize", onResize); if (t) window.clearTimeout(t); };
  }, []);


  useEffect(() => {
    // Prewarm on first user interaction: create AudioContext and load worklet module
    if (typeof window === 'undefined') return;
    const onFirstInteract = async () => {
      if (interactedRef.current) return;
      interactedRef.current = true;
      try {
        const ACtor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
        if (!ACtor) return;
        const ctx = audioCtxRef.current ?? new ACtor();
        audioCtxRef.current = ctx;
        // Prepare worklet blob URL once
        if (!workletUrlRef.current) {
          const code = `class NoiseProcessor extends AudioWorkletProcessor{process(i,o,p){const out=o[0];for(let ch=0;ch<out.length;ch++){const c=out[ch];for(let i=0;i<c.length;i++){c[i]=Math.random()*2-1}}return true}};registerProcessor('noise',NoiseProcessor);`;
          const blob = new Blob([code], { type: 'application/javascript' });
          workletUrlRef.current = URL.createObjectURL(blob);
        }
        // Load module ahead of time if supported
  const hasWorklet = 'audioWorklet' in ctx && typeof ctx.audioWorklet.addModule === 'function';
        if (hasWorklet && workletUrlRef.current && !workletReadyRef.current) {
          await ctx.audioWorklet!.addModule(workletUrlRef.current);
          workletReadyRef.current = true;
        }
      } catch {}
    };

    window.addEventListener('pointerdown', onFirstInteract, { once: true });
    window.addEventListener('keydown', onFirstInteract, { once: true });
    window.addEventListener('touchstart', onFirstInteract, { once: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstInteract);
      window.removeEventListener('keydown', onFirstInteract);
      window.removeEventListener('touchstart', onFirstInteract);
    };
  }, []);

  useEffect(() => {
    if (!rainOn) {
      // fade out and stop
      const gain = nodesRef.current.gain;
      let to: number | null = null;
      if (gain) {
        try {
          const now = audioCtxRef.current?.currentTime ?? 0;
          gain.gain.cancelScheduledValues(now);
          gain.gain.setTargetAtTime(0, now, 0.2);
          // after fade-out, disconnect and optionally suspend context
          to = window.setTimeout(() => {
            try { if (nodesRef.current.noise) nodesRef.current.noise.disconnect(); } catch {}
            try { if (nodesRef.current.filter) nodesRef.current.filter.disconnect(); } catch {}
            try { if (nodesRef.current.gain) nodesRef.current.gain.disconnect(); } catch {}
            // clear processor handler if existed
            try {
              const n = nodesRef.current.noise as ScriptProcessorNode | null | undefined;
              if (n && "onaudioprocess" in n) { n.onaudioprocess = null; }
            } catch {}
            nodesRef.current = {};
            if (!rainMusicOn) {
              try { audioCtxRef.current?.suspend?.(); } catch {}
            }
          }, 260);
        } catch {}
      }
      return () => { if (to) window.clearTimeout(to); };
    }

    // Create audio context lazily
    // Create AudioContext with webkit fallback (Safari)
    const ACtor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!ACtor) return; // environment doesn't support Web Audio
    const ctx = audioCtxRef.current ?? new ACtor();
    audioCtxRef.current = ctx;

    let cancelled = false;

    // Use simple noise via ScriptProcessor fallback if Worklet unavailable
    const setup = async () => {
      try {
        // White noise via AudioWorklet if available (lightweight)
        const hasWorklet = "audioWorklet" in ctx && typeof ctx.audioWorklet.addModule === "function";
        if (hasWorklet) {
          // Use prewarmed module if available; else load now
          if (!workletReadyRef.current && workletUrlRef.current) {
            await ctx.audioWorklet!.addModule(workletUrlRef.current);
            workletReadyRef.current = true;
          }
          if (cancelled) return;
          const noise = new AudioWorkletNode(ctx, 'noise');
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.value = 1200; // soften
          const gain = ctx.createGain();
          gain.gain.value = 0; // fade in
          noise.connect(filter).connect(gain).connect(ctx.destination);
          nodesRef.current = { noise, filter, gain };
          const now = ctx.currentTime;
          gain.gain.setTargetAtTime(0.22, now, 0.4); // fade-in
          return;
        }
      } catch {}

      // Fallback: ScriptProcessor white noise
  const bufferSize = 4096;
      const processor: ScriptProcessorNode = ctx.createScriptProcessor(bufferSize, 1, 1);
      processor.onaudioprocess = function (e) {
        const out = e.outputBuffer.getChannelData(0);
        for (let i = 0; i < out.length; i++) out[i] = Math.random() * 2 - 1;
      };
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1400;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      processor.connect(filter).connect(gain).connect(ctx.destination);
  nodesRef.current = { noise: processor, filter, gain };
      const now = ctx.currentTime;
      gain.gain.setTargetAtTime(0.22, now, 0.4);
    };

  // Defer heavy work until after next paint to improve INP
  scheduleAfterPaint(() => { setup(); });

    return () => { cancelled = true; };
  }, [rainOn, rainMusicOn]);

  const toggleRain = async () => {
    // iOS/Chrome need resume on interaction
    try { await audioCtxRef.current?.resume?.(); } catch {}
    // If turning on noise rain, turn off rain music to avoid overlap
    setRainMusicOn(false);
    setRainOn((v) => !v);
  };

  const toggleRainMusic = async () => {
    try { await audioCtxRef.current?.resume?.(); } catch {}
    // If turning on rain music, turn off noise rain to avoid overlap
    setRainOn(false);
    setRainMusicOn((v) => !v);
  };

  // Gentle rain music (generative pad)
  useEffect(() => {
    if (!rainMusicOn) {
      // fade out if exists
      const gain = musicRef.current.gain;
      if (gain) {
        try {
          const now = audioCtxRef.current?.currentTime ?? 0;
          gain.gain.cancelScheduledValues(now);
          gain.gain.setTargetAtTime(0, now, 0.3);
        } catch {}
      }
      // stop scheduler
      if (musicRef.current.intervalId) {
        clearInterval(musicRef.current.intervalId);
        musicRef.current.intervalId = null;
      }
      // if no other audio active, suspend context
      if (!rainOn) {
        try { audioCtxRef.current?.suspend?.(); } catch {}
      }
      return;
    }

    const ACtor = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!ACtor) return;
    const ctx = audioCtxRef.current ?? new ACtor();
    audioCtxRef.current = ctx;

    // Build a soft pad chain: filter -> delay -> feedback -> gain -> destination
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1500;
    const delay = ctx.createDelay();
    delay.delayTime.value = 0.32;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.35;
    const gain = ctx.createGain();
    gain.gain.value = 0; // fade-in later

    filter.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(gain);
    gain.connect(ctx.destination);

    musicRef.current = { ...musicRef.current, filter, delay, feedback, gain };

    // C minor pentatonic-ish freqs
    const freqs = [261.63, 311.13, 349.23, 392.0, 466.16, 523.25];

    const playNote = () => {
      const now = ctx.currentTime;
      const freq = freqs[Math.floor(Math.random() * freqs.length)];
      const dur = 2.2 + Math.random() * 0.6; // 2.2s to 2.8s
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      const eg = ctx.createGain();
      eg.gain.setValueAtTime(0, now);
      eg.gain.linearRampToValueAtTime(0.12, now + 0.08);
      eg.gain.setTargetAtTime(0.0, now + 0.2, 0.9);
      osc.connect(eg).connect(filter);
      osc.start(now);
      osc.stop(now + dur);
      osc.onended = () => {
        try { eg.disconnect(); } catch {}
        try { osc.disconnect(); } catch {}
      };
    };

    // Schedule notes with random-ish interval
    const base = 1800 + Math.random() * 1200; // 1.8s - 3.0s
    playNote();
    const id = window.setInterval(playNote, base);
    musicRef.current.intervalId = id;

    // Fade-in master gain
    const now = ctx.currentTime;
    gain.gain.setTargetAtTime(0.18, now, 0.5);

    // Cleanup when turning off or unmount
    return () => {
      clearInterval(id);
      musicRef.current.intervalId = null;
      try { gain.disconnect(); } catch {}
      try { delay.disconnect(); } catch {}
      try { feedback.disconnect(); } catch {}
      try { filter.disconnect(); } catch {}
    };
  }, [rainMusicOn, rainOn]);

  // Volume control effect for active audio
  useEffect(() => {
    const g = nodesRef.current.gain || musicRef.current.gain;
    if (!g) return;
    try {
      const now = audioCtxRef.current?.currentTime ?? 0;
      g.gain.cancelScheduledValues(now);
      // Scale to the profile of each source
      const base = nodesRef.current.gain ? 0.22 : 0.18; // rain vs music
      g.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)) * base, now, 0.15);
    } catch {}
  }, [volume, rainOn, rainMusicOn]);

  // Pause/Resume audio processing without changing source states
  useEffect(() => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    (async () => {
      try {
        if (audioPaused) {
          await ctx.suspend?.();
        } else {
          await ctx.resume?.();
        }
      } catch {}
    })();
  }, [audioPaused]);

  // Sleep timer: fade-out and stop audio after chosen minutes
  useEffect(() => {
    if (sleepToRef.current) {
      clearTimeout(sleepToRef.current);
      sleepToRef.current = null;
    }
    if (sleepMin > 0 && (rainOn || rainMusicOn)) {
      const id = window.setTimeout(() => {
        // Trigger existing fade-out logic by toggling off
        if (rainOn) setRainOn(false);
        if (rainMusicOn) setRainMusicOn(false);
      }, sleepMin * 60_000);
      sleepToRef.current = id;
      return () => {
        if (sleepToRef.current) clearTimeout(sleepToRef.current);
        sleepToRef.current = null;
      };
    }
  }, [sleepMin, rainOn, rainMusicOn]);
  return (
    <div className="relative min-h-dvh overflow-hidden font-sans">
      {/* Starry sky background layers */}
      <div className="pointer-events-none absolute inset-0 bg-night/100">
        <div className="stars-layer stars-1" />
        <div className="stars-layer stars-2" />
        <div className="stars-layer stars-3" />
  <TwinklingStars count={starCounts.twinkle} paused={pausedAnims} />
  <ShootingStars count={starCounts.shooting} paused={pausedAnims} />
      </div>

    {/* Gentle gradient horizon */}
    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[30vh] sm:h-[40vh] md:h-[45vh] bg-horizon-gradient" />

      {/* Moon */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-4 top-6 size-20 rounded-full bg-moon shadow-moon animate-float sm:right-12 sm:top-12 sm:size-28 md:size-36"
      />

      {/* Content */}
      <main className="relative z-10 mx-auto flex min-h-dvh max-w-xl flex-col items-center justify-center gap-8 p-6 text-center sm:max-w-2xl sm:gap-10 sm:p-8 md:max-w-3xl md:p-12">
        <h1 className="text-4xl font-semibold tracking-tight text-white drop-shadow-sm sm:text-6xl md:text-7xl">
          Chúc bé ngủ ngon😴
        </h1>
        <p className="max-w-prose text-balance text-base/relaxed text-white/80 sm:text-lg/relaxed md:text-xl/relaxed">
          Đêm đã về rồi, hãy buông bỏ mọi muộn phiền và để giấc mơ dịu dàng đưa bé tới bình yên.
          Chúc bé có một giấc ngủ ngon, an lành và thức dậy với thật nhiều năng lượng.
        </p>

        <div className="glass-card">
          <p className="text-white/90">
            Gợi ý nhỏ: hít thở chậm 4 giây — giữ 4 giây — thở ra 6 giây. Lặp lại vài lần để tâm trí thư thái.
          </p>
        </div>

        <div className="flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:items-center">
          <button
            type="button"
            className="btn-primary w-full sm:w-auto"
            onClick={toggleRain}
          >
            {rainOn ? "Tắt tiếng mưa" : "Nghe âm thanh mưa"}
          </button>
          <button
            type="button"
            className="btn-ghost w-full sm:w-auto"
            onClick={toggleRainMusic}
          >
            {rainMusicOn ? "Tắt nhạc" : "Nhạc"}
          </button>
          <label className="flex items-center gap-2 text-white/80">
            <input type="checkbox" checked={pausedAnims} onChange={(e) => setPausedAnims(e.target.checked)} />
            Tạm dừng hiệu ứng
          </label>
          <label className="flex items-center gap-2 text-white/80">
            <input
              type="checkbox"
              checked={audioPaused}
              onChange={(e) => setAudioPaused(e.target.checked)}
            />
            Tạm dừng âm thanh
          </label>
          
          <div className="flex items-center gap-2 text-white/80">
            <span className="text-xs">Âm lượng</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(volume * 100)}
              onChange={(e) => setVolume(Number(e.target.value) / 100)}
            />
          </div>

          <div className="flex items-center gap-2 text-white/80">
            <span className="text-xs">Hẹn giờ ngủ</span>
            <select
              className="bg-transparent border border-white/20 rounded px-2 py-1 text-sm"
              value={sleepMin}
              onChange={(e) => setSleepMin(Number(e.target.value))}
            >
              <option className="bg-[#0b1020]" value={0}>Tắt</option>
              <option className="bg-[#0b1020]" value={15}>15 phút</option>
              <option className="bg-[#0b1020]" value={30}>30 phút</option>
              <option className="bg-[#0b1020]" value={60}>60 phút</option>
            </select>
          </div>
        </div>

        <footer className="mt-4 text-xs text-white/50">
          Made with ♥ — ngủ ngon nhé
        </footer>
      </main>
    </div>
  );
}
