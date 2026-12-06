"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { getLenis } from "./SmoothScroll";

const SECTIONS = [
  { id: "section-collapse", index: "01", label: "The Collapse" },
  { id: "section-radar", index: "02", label: "Crisis Radar" },
  { id: "section-abyss", index: "03", label: "The Abyss" },
  { id: "section-table", index: "04", label: "The Drop Zone" },
  { id: "section-flopindex", index: "05", label: "Flop Index" },
  { id: "section-screams", index: "06", label: "Screams" },
] as const;

export function StickySectionRail() {
  const [activeId, setActiveId] = useState<string>(SECTIONS[0].id);
  const [scrollPercent, setScrollPercent] = useState(0);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);
  const dotRef = useRef<HTMLDivElement | null>(null);
  const mobileProgressRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;

      const readingLine = window.innerHeight * 0.42;
      let currentId: string = SECTIONS[0].id;

      for (const section of SECTIONS) {
        const element = document.getElementById(section.id);

        if (element && element.getBoundingClientRect().top <= readingLine) {
          currentId = section.id;
        }
      }

      setActiveId(currentId);

      const scrollable =
        document.documentElement.scrollHeight - window.innerHeight;
      const progress =
        scrollable > 0
          ? Math.min(1, Math.max(0, window.scrollY / scrollable))
          : 0;

      if (progressRef.current) {
        progressRef.current.style.transform = `scaleY(${progress})`;
      }

      if (mobileProgressRef.current) {
        mobileProgressRef.current.style.transform = `scaleX(${progress})`;
      }

      const nextPercent = Math.round(progress * 100);
      setScrollPercent((current) =>
        current === nextPercent ? current : nextPercent,
      );

      if (dotRef.current && trackRef.current) {
        const travel = Math.max(
          0,
          trackRef.current.clientHeight - dotRef.current.clientHeight,
        );
        dotRef.current.style.transform = `translateY(${progress * travel}px)`;
      }
    };

    const schedule = () => {
      if (!frame) {
        frame = requestAnimationFrame(update);
      }
    };

    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);

    return () => {
      if (frame) {
        cancelAnimationFrame(frame);
      }

      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  const handleNavigate = (
    event: MouseEvent<HTMLAnchorElement>,
    sectionId: string,
  ) => {
    event.preventDefault();

    const target = document.getElementById(sectionId);

    if (!target) {
      return;
    }

    const lenis = getLenis();

    if (lenis) {
      lenis.scrollTo(target, { duration: 1.1 });
    } else {
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;

      target.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    }

    window.history.replaceState(null, "", `#${sectionId}`);
  };

  return (
    <>
      <div
        role="progressbar"
        aria-label="Archive reading progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={scrollPercent}
        className="mobile-progress fixed inset-x-0 top-[var(--chrome-offset)] z-[90] h-[3px] bg-[var(--track)] min-[1100px]:hidden"
      >
        <div
          ref={mobileProgressRef}
          className="h-full w-full origin-left bg-alarm motion-safe:transition-transform"
          style={{ transform: "scaleX(0)" }}
        />
      </div>

      <aside
        aria-label="Archive sections"
        className="fixed top-1/2 left-6 z-[80] hidden w-[var(--rail-width)] -translate-y-[45%] min-[1100px]:block"
      >
        <div className="relative pl-6">
          <div
            ref={trackRef}
            aria-hidden="true"
            className="absolute top-1 bottom-1 left-0 w-px bg-[var(--track)]"
          >
            <div
              ref={progressRef}
              className="h-full w-full origin-top bg-alarm motion-safe:transition-transform"
              style={{ transform: "scaleY(0)" }}
            />
            <div
              ref={dotRef}
              className="absolute -left-1 top-0 h-[9px] w-[9px] rounded-full border-2 border-canvas bg-alarm shadow-[0_0_0_3px_var(--accent-soft)]"
            />
          </div>

          <nav aria-label="Archive sections" className="grid gap-2">
            {SECTIONS.map((section) => {
              const isActive = activeId === section.id;

              return (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  aria-current={isActive ? "true" : undefined}
                  onClick={(event) => handleNavigate(event, section.id)}
                  className={`grid min-h-11 grid-cols-[26px_1fr] items-start gap-2 rounded-sm py-2.5 text-[10px] leading-[1.45] transition-colors duration-[var(--duration-fast)] ease-[var(--ease-enter)] hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus)] type-mono ${
                    isActive ? "font-bold text-ink" : "text-ink-tertiary"
                  }`}
                >
                  <span
                    className={`tabular-nums ${isActive ? "text-alarm" : ""}`}
                  >
                    §{section.index}
                  </span>
                  <span>{section.label}</span>
                </a>
              );
            })}
          </nav>
        </div>
      </aside>
    </>
  );
}
