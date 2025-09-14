"use client";

import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";

type Props = {
  count?: number;
  paused?: boolean;
};

export default function TwinklingStars({ count = 88, paused = false }: Props) {
  const starsRef = useRef<Array<HTMLDivElement | null>>([]);
  const tweensRef = useRef<gsap.core.Tween[]>([]);

  useLayoutEffect(() => {
    if (typeof window === "undefined") return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduce) return;

  const tl: gsap.core.Tween[] = [];
  let resizeTimer: number | null = null;
    const place = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      starsRef.current.forEach((el) => {
        if (!el) return;
        const x = gsap.utils.random(0, w);
        const y = gsap.utils.random(0, h);
        const size = gsap.utils.random(0.8, 2.2);
        gsap.set(el, {
          x, y,
          opacity: gsap.utils.random(0.25, 0.75),
          scale: gsap.utils.random(0.8, 1.2),
          css: { "--s": `${size}px` },
        });
      });
    };

    place();

    starsRef.current.forEach((el) => {
      if (!el) return;
      const t = gsap.to(el, {
        opacity: () => gsap.utils.random(0.35, 1),
        scale: () => gsap.utils.random(0.9, 1.45),
        duration: () => gsap.utils.random(0.9, 2.2),
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
        repeatDelay: gsap.utils.random(0.2, 1.2),
        onRepeat: () => {
          // randomize per cycle and bump glow peaks
          const g = gsap.utils.random(0.7, 1.0);
          const g2 = gsap.utils.random(0.4, 0.9);
          gsap.set(el, {
            opacity: gsap.utils.random(0.35, 1),
            scale: gsap.utils.random(0.9, 1.45),
            css: { "--g": g, "--g2": g2 }
          });
        }
      });
      tl.push(t);
      tweensRef.current.push(t);
    });

    const onResize = () => {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        place();
        resizeTimer = null;
      }, 120);
    };
    const onVisibility = () => {
      const hidden = document.visibilityState === "hidden";
      tl.forEach(t => t.paused(hidden));
      tweensRef.current.forEach(t => t.paused(hidden));
    };
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      if (resizeTimer) window.clearTimeout(resizeTimer);
      tl.forEach(t => t.kill());
      tweensRef.current.forEach(t => t.kill());
      tweensRef.current = [];
    };
  }, []);

  useLayoutEffect(() => {
    tweensRef.current.forEach(t => t.paused(paused));
  }, [paused]);

  return (
    <div className="twinkle-stars">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          ref={(el) => { starsRef.current[i] = el; }}
          className="twinkle-star"
        />
      ))}
    </div>
  );
}
