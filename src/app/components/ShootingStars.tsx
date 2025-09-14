"use client";

import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";

type Props = {
  count?: number;
  onStarStart?: () => void;
  onStarComplete?: () => void;
  paused?: boolean;
};

export default function ShootingStars({ count = 12, onStarStart, onStarComplete, paused = false }: Props) {
  const starsRef = useRef<Array<HTMLDivElement | null>>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timelinesRef = useRef<gsap.core.Timeline[]>([]);

  useLayoutEffect(() => {
    if (typeof window === "undefined") return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduce) return;

  const timelines: gsap.core.Timeline[] = [];
  timelinesRef.current = [];
  let resizeTimer: number | null = null;
  let isHidden = false;
  const vw = () => window.innerWidth;
  const vh = () => window.innerHeight;

  starsRef.current.forEach((el, i) => {
      if (!el) return;
      // Uniformly distribute along the top edge
  const w = vw();
  const h = vh();
      const segments = Math.max(starsRef.current.length, 1);
      const xFrac = (i + gsap.utils.random(0.05, 0.95)) / segments; // jitter within segment
      const startX = xFrac * w;
  const startY = gsap.utils.random(-0.02, 0.02) * h; // near/just inside top to avoid clipping delay
      // Alternate diagonals left/right for balance
      const goRight = i % 2 === 0;
      const endX = goRight ? w + gsap.utils.random(0.1, 0.3) * w : -gsap.utils.random(0.1, 0.3) * w;
      const endY = h + gsap.utils.random(0.2, 0.4) * h;
      const angle = Math.atan2(endY - startY, endX - startX) * 180 / Math.PI;
  const d = gsap.utils.random(4.6, 7.4, 0.1); // slightly longer for smoothness
  // No initial delay: start immediately
      const tail = `${Math.round(gsap.utils.random(100, 220))}px`;

      // Hide until its own start to avoid visible idle time
      gsap.set(el, {
        x: startX,
        y: startY,
        rotation: angle,
        opacity: 0,
        transformOrigin: "50% 50%",
        css: { "--tail": tail, "--tailScale": 1 },
      });

      const startDelay = gsap.utils.random(0, 2.4, 0.1) + i * 0.05; // distribute initial starts
      const betweenDelay = gsap.utils.random(0.7, 1.8, 0.1); // distribute repeats
      const tl = gsap.timeline({ repeat: -1, repeatDelay: betweenDelay, delay: startDelay });
      tl.call(() => { onStarStart?.(); }, [], 0)
        .set(el, { opacity: 1 }, 0)
        .to(el, {
          x: endX,
          y: endY,
          rotation: angle,
          force3D: true,
          duration: d,
          ease: "power2.in", // smoother acceleration curve
        }, 0)
        .call(() => { onStarComplete?.(); }, [], ">")
        .to(el, { opacity: 0, duration: gsap.utils.random(0.22, 0.32, 0.01), ease: "sine.in" }, ">-0.1");

      timelines.push(tl);
      timelinesRef.current.push(tl);
    });

    const rebuild = () => {
      // Recalculate targets on resize for better scaling
      timelines.forEach(tl => tl.kill());
      timelinesRef.current.forEach(tl => tl.kill());
      timelinesRef.current = [];
      starsRef.current.forEach((el, i) => {
        if (!el) return;
  const w = vw();
  const h = vh();
        const segments = Math.max(starsRef.current.length, 1);
        const xFrac = (i + gsap.utils.random(0.05, 0.95)) / segments;
        const startX = xFrac * w;
  const startY = gsap.utils.random(-0.02, 0.02) * h;
        const goRight = i % 2 === 0;
        const endX = goRight ? w + gsap.utils.random(0.1, 0.3) * w : -gsap.utils.random(0.1, 0.3) * w;
        const endY = h + gsap.utils.random(0.2, 0.4) * h;
        const angle = Math.atan2(endY - startY, endX - startX) * 180 / Math.PI;
  const d = gsap.utils.random(4.6, 7.4, 0.1); // slightly longer for smoothness
  // No initial delay on resize rebuild
        const tail = `${Math.round(gsap.utils.random(100, 220))}px`;

        gsap.set(el, { x: startX, y: startY, rotation: angle, opacity: 0, transformOrigin: "50% 50%", css: { "--tail": tail, "--tailScale": 1 } });
        const startDelay = gsap.utils.random(0, 2.4, 0.1) + i * 0.05;
        const betweenDelay = gsap.utils.random(0.7, 1.8, 0.1);
        const tl = gsap.timeline({ repeat: -1, repeatDelay: betweenDelay, delay: startDelay });
        tl.call(() => { onStarStart?.(); }, [], 0)
          .set(el, { opacity: 1 }, 0)
          .to(el, { x: endX, y: endY, rotation: angle, force3D: true, duration: d, ease: "power2.in" }, 0)
          .call(() => { onStarComplete?.(); }, [], ">")
          .to(el, { opacity: 0, duration: gsap.utils.random(0.22, 0.32, 0.01), ease: "sine.in" }, ">-0.1");
        timelines.push(tl);
        timelinesRef.current.push(tl);
      });
    };

    const onResize = () => {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        rebuild();
        resizeTimer = null;
      }, 120);
    };

    const onVisibility = () => {
      isHidden = document.visibilityState === "hidden";
      timelines.forEach(tl => tl.paused(isHidden));
    };

    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      if (resizeTimer) window.clearTimeout(resizeTimer);
      timelines.forEach(tl => tl.kill());
      timelinesRef.current.forEach(tl => tl.kill());
      timelinesRef.current = [];
    };
  }, [onStarStart, onStarComplete]);

  // External pause/resume
  useLayoutEffect(() => {
    timelinesRef.current.forEach(tl => tl.paused(paused));
  }, [paused]);

  return (
    <div ref={containerRef} className="gsap-stars">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          ref={(el) => { starsRef.current[i] = el; }}
          className="gsap-star"
        />
      ))}
    </div>
  );
}
