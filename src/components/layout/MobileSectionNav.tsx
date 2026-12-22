"use client";

import { useEffect, useRef, useState } from "react";
import { List } from "lucide-react";
import { SECTION_NAV, resolveActiveSection } from "@/lib/section-nav";
import { scrollToSection } from "./section-scroll";

export function MobileSectionNav() {
  const [activeId, setActiveId] = useState<string>(SECTION_NAV[0].id);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);

  const active =
    SECTION_NAV.find((section) => section.id === activeId) ?? SECTION_NAV[0];

  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;

      const readingLine = window.innerHeight * 0.42;
      const tops = SECTION_NAV.map((section) => {
        const element = document.getElementById(section.id);
        return element ? element.getBoundingClientRect().top : null;
      });

      setActiveId(resolveActiveSection(SECTION_NAV, tops, readingLine).id);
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

  useEffect(() => {
    if (!open) {
      return;
    }

    panelRef.current?.querySelector<HTMLAnchorElement>("a")?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return (
    <div
      ref={containerRef}
      className="fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] z-[85] flex flex-col items-end gap-2 min-[1100px]:hidden"
    >
      {open ? (
        <nav
          ref={panelRef}
          id="mobile-section-nav-panel"
          aria-label="Archive sections"
          className="w-60 max-w-[calc(100vw-2rem)] rounded-[14px] border border-hairline bg-surface p-1.5 text-ink shadow-[0_1px_4px_var(--shadow-color)]"
        >
          <p className="type-eyebrow px-3 pt-2 pb-1.5">Sections</p>
          <div className="grid gap-0.5">
            {SECTION_NAV.map((section) => {
              const isActive = activeId === section.id;

              return (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  aria-current={isActive ? "true" : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    setOpen(false);
                    scrollToSection(section.id);
                  }}
                  className={`grid min-h-11 grid-cols-[28px_1fr] items-center gap-2 rounded-sm px-3 py-2 text-[11px] leading-[1.35] hover:bg-surface-elevated hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus)] motion-safe:transition-colors motion-safe:duration-[var(--duration-fast)] motion-safe:ease-[var(--ease-enter)] type-mono ${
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
          </div>
        </nav>
      ) : null}

      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="mobile-section-nav-panel"
        aria-label={`Archive sections — active: §${active.index} ${active.label}`}
        onClick={() => setOpen((current) => !current)}
        className="inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-[12px] border border-hairline bg-surface text-ink shadow-[0_1px_4px_var(--shadow-color)] hover:border-hairline-active hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus)] motion-safe:transition-[color,background-color,border-color,transform] motion-safe:duration-[var(--duration-fast)] motion-safe:ease-[var(--ease-enter)] motion-safe:active:scale-[0.96]"
      >
        <List aria-hidden="true" className="h-5 w-5" strokeWidth={1.7} />
      </button>
    </div>
  );
}
