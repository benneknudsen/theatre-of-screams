"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import copy from "../../../docs/design/copy.en.json";
import { useSnapshot } from "@/context/SnapshotContext";
import { copyFacts, fillTemplate } from "@/lib/copy-facts";
import { simulation } from "@/lib/simulation";
import { status } from "@/lib/status";
import type { SnapshotMode } from "@/types/snapshot";

type Theme = "programme" | "defcon1";

const THEME_STORAGE_KEY = "mufc-archive-theme";
const THEME_EVENT = "mufc-theme-change";

function getThemeSnapshot(): Theme {
  if (typeof document === "undefined") {
    return "programme";
  }

  return document.documentElement.dataset.theme === "defcon1"
    ? "defcon1"
    : "programme";
}

function getServerThemeSnapshot(): Theme {
  return "programme";
}

function subscribeToTheme(callback: () => void) {
  window.addEventListener(THEME_EVENT, callback);
  window.addEventListener("storage", callback);

  return () => {
    window.removeEventListener(THEME_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* A blocked storage API must not break the in-memory theme. */
  }

  window.dispatchEvent(new Event(THEME_EVENT));
}

const COPY_FACTS = copyFacts(status, simulation);

const SNAPSHOT_OPTIONS: {
  mode: SnapshotMode;
  fullLabel: string;
  shortLabel: string;
  ariaLabel: string;
}[] = [
  {
    mode: "current",
    fullLabel: fillTemplate(copy.snapshot.current, COPY_FACTS),
    shortLabel: "Present",
    ariaLabel: `Show the current standings after matchday ${status.gameweek}`,
  },
  {
    mode: "previous",
    fullLabel: fillTemplate(copy.snapshot.previous, COPY_FACTS),
    shortLabel: `MD ${status.previousGameweek}`,
    ariaLabel: `Show the matchday ${status.previousGameweek} baseline, before the latest match`,
  },
];

export function Header() {
  const { mode, setMode, snapshot } = useSnapshot();
  const theme = useSyncExternalStore(
    subscribeToTheme,
    getThemeSnapshot,
    getServerThemeSnapshot,
  );

  useEffect(() => {
    const content = theme === "defcon1" ? "#111012" : "#FAF7EF";
    let meta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );

    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }

    meta.content = content;
  }, [theme]);

  const toggleTheme = () => {
    applyTheme(theme === "programme" ? "defcon1" : "programme");
  };

  const isDark = theme === "defcon1";
  const themeAction = isDark ? "Switch to light theme" : "Switch to dark theme";
  const themeLabel = isDark ? "Light" : "Dark";

  return (
    <header className="fixed inset-x-0 top-0 z-[100] flex h-[var(--header-height)] items-center gap-2 border-b border-hairline bg-header px-3 backdrop-blur-xl sm:gap-4 sm:px-4 xl:gap-6 xl:px-6">
      <Link
        href="#section-collapse"
        aria-label="The Theatre of Screams archive home"
        className="mr-auto flex min-w-0 items-center gap-3 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus)]"
      >
        <span className="grid h-8 w-[42px] flex-none place-items-center bg-ink text-sm font-extrabold tracking-[0.03em] text-canvas type-display">
          MUN
        </span>
        <span className="hidden truncate text-[10px] leading-tight tracking-[0.03em] text-ink-secondary type-mono md:block">
          The Theatre of Screams // 2026–27 Archive
        </span>
      </Link>

      <div className="hidden flex-none items-center gap-2 whitespace-nowrap text-[10px] leading-tight text-ink-secondary type-mono xl:flex">
        <span
          aria-hidden="true"
          className={`h-1.5 w-1.5 rounded-full ${
            mode === "previous"
              ? "bg-alarm"
              : "bg-positive shadow-[0_0_0_3px_var(--trend-positive-bg)]"
          }`}
        />
        <span>{snapshot.headerStatus}</span>
      </div>

      <div
        role="group"
        aria-label="Matchday snapshot / time machine"
        className="inline-flex h-8 items-center gap-0.5 rounded-[10px] border border-hairline bg-surface-elevated p-0.5 sm:h-9 sm:gap-1 sm:rounded-[12px] sm:p-1"
      >
        {SNAPSHOT_OPTIONS.map((option) => {
          const isActive = mode === option.mode;

          return (
            <button
              key={option.mode}
              type="button"
              aria-label={option.ariaLabel}
              aria-pressed={isActive}
              onClick={() => setMode(option.mode)}
              className={`inline-flex h-7 items-center justify-center gap-1 rounded-[8px] px-2 text-[10px] font-bold leading-none whitespace-nowrap transition-[color,background-color,box-shadow,transform] duration-[var(--duration-fast)] ease-[var(--ease-enter)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] active:scale-[0.96] sm:h-7 sm:gap-1.5 sm:rounded-[10px] sm:px-3 sm:text-[11px] ${
                isActive
                  ? "bg-surface text-ink shadow-[0_1px_4px_var(--shadow-color)]"
                  : "text-ink-secondary hover:bg-surface/60 hover:text-ink"
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 flex-none rounded-full transition-colors duration-[var(--duration-fast)] ${
                  isActive
                    ? option.mode === "previous"
                      ? "bg-alarm shadow-[0_0_0_3px_var(--accent-soft)]"
                      : "bg-positive shadow-[0_0_0_3px_var(--trend-positive-bg)]"
                    : "bg-ink-tertiary"
                }`}
              />
              <span className="hidden md:inline">{option.fullLabel}</span>
              <span className="md:hidden">{option.shortLabel}</span>
            </button>
          );
        })}
      </div>

      <span role="status" aria-live="polite" className="sr-only">
        {snapshot.announcement}
      </span>

      <button
        type="button"
        onClick={toggleTheme}
        aria-label={themeAction}
        aria-pressed={theme === "defcon1"}
        className="inline-flex h-8 w-8 flex-none items-center justify-center gap-2 rounded-[10px] border border-hairline p-0 text-ink-secondary transition-[color,background-color,border-color] duration-[var(--duration-fast)] ease-[var(--ease-enter)] hover:border-hairline-active hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)] active:scale-[0.98] sm:h-9 sm:w-9 sm:rounded-[12px] lg:w-auto lg:px-3"
      >
        {theme === "programme" ? (
          <Moon aria-hidden="true" className="h-4 w-4" strokeWidth={1.7} />
        ) : (
          <Sun aria-hidden="true" className="h-4 w-4" strokeWidth={1.7} />
        )}
        <span className="hidden whitespace-nowrap text-[10px] font-bold type-mono lg:inline">
          {themeLabel}
        </span>
      </button>
    </header>
  );
}
