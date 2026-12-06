"use client";

import { useEffect, type ReactNode } from "react";
import type Lenis from "lenis";

let activeLenis: Lenis | null = null;

export function getLenis(): Lenis | null {
  return activeLenis;
}

export function SmoothScroll({ children }: { children: ReactNode }) {
  useEffect(() => {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let lenis: Lenis | null = null;
    let cancelled = false;

    const stop = () => {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      if (lenis) {
        lenis.destroy();
        if (activeLenis === lenis) {
          activeLenis = null;
        }
        lenis = null;
      }
    };

    const start = async () => {
      stop();

      if (motionQuery.matches) {
        return;
      }

      const lenisModule = await import("lenis");

      if (cancelled) {
        return;
      }

      const instance = new lenisModule.default({
        duration: 1.1,
        smoothWheel: true,
        anchors: true,
      });

      lenis = instance;
      activeLenis = instance;

      const raf = (time: number) => {
        instance.raf(time);
        frame = requestAnimationFrame(raf);
      };

      frame = requestAnimationFrame(raf);
    };

    const onMotionPreferenceChange = () => {
      void start();
    };

    void start();
    motionQuery.addEventListener("change", onMotionPreferenceChange);

    return () => {
      cancelled = true;
      motionQuery.removeEventListener("change", onMotionPreferenceChange);
      stop();
    };
  }, []);

  return <>{children}</>;
}
