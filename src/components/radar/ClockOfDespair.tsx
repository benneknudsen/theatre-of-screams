"use client";

import { useEffect, useState } from "react";
import { useSnapshot } from "@/context/SnapshotContext";
import {
  clockBody,
  clockEyebrow,
  clockParts,
  viewedStatus,
  wonLatestMatch,
} from "@/lib/match-notes";
import { status } from "@/lib/status";

interface ClockUnit {
  value: string;
  label: string;
}

function ClockPills({ units }: { units: ClockUnit[] }) {
  return (
    <div
      aria-hidden="true"
      className="mt-8 grid grid-cols-4 gap-2 sm:gap-3 lg:flex-1 lg:items-stretch"
    >
      {units.map((unit) => (
        <div
          key={unit.label}
          className="flex flex-col justify-center rounded-[12px] bg-[var(--bg-surface-elevated)] px-2 py-4 text-center"
        >
          <p className="type-stat text-3xl text-ink tabular-nums sm:text-4xl">
            {unit.value}
          </p>
          <p className="type-eyebrow mt-2">{unit.label}</p>
        </div>
      ))}
    </div>
  );
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function ClockOfDespair({ className }: { className?: string }) {
  const { isPresentDay } = useSnapshot();
  // `viewedStatus` freezes the earlier snapshot's clock at the kick-off
  // of the fixture after its latest played match, so its timestamp is
  // already that kick-off (in a blank round, not the later last match).
  const viewed = viewedStatus(status, isPresentDay);
  const victorySecured = wonLatestMatch(viewed);

  // Real time only after mount: the first render (SSR and hydration) uses
  // `viewed.updatedAt` — exactly the HTML the server sent — so there is no
  // hydration mismatch and no interval before mount. The snapshot view
  // never ticks: it stays frozen at `viewed.updatedAt`.
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (!isPresentDay) return;

    const tick = () => setNow(Date.now());
    tick();
    const interval = setInterval(tick, 1_000);
    const onVisibilityChange = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isPresentDay]);

  const effectiveNow =
    isPresentDay && now !== null ? now : Date.parse(viewed.updatedAt);
  const parts = clockParts(viewed.form.current.lastWin?.kickoff, effectiveNow);
  const days = parts.days;

  const units: ClockUnit[] = [
    { value: pad(days), label: "Days" },
    { value: pad(parts.hours), label: "Hours" },
    { value: pad(parts.minutes), label: "Minutes" },
    { value: pad(parts.seconds), label: "Seconds" },
  ];

  return (
    <article
      className={`bento-card flex flex-col p-6 sm:p-8 ${className ?? ""}`}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="type-eyebrow">{clockEyebrow(viewed)}</p>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-bold tracking-wider uppercase type-mono ${
            victorySecured
              ? "border-positive text-positive"
              : "border-alarm text-alarm"
          }`}
        >
          <span aria-hidden="true">●</span>
          {victorySecured ? "Victory secured" : "Clock running"}
        </span>
      </div>

      <h3 className="mt-3 text-3xl text-ink">
        {victorySecured ? "Victory Secured" : "Clock of Despair"}
      </h3>

      <ClockPills units={units} />

      <div className="mt-6 border-t border-hairline pt-4 lg:mt-auto">
        <p
          className={`type-mono text-xs font-bold ${
            victorySecured ? "text-positive" : "text-alarm"
          }`}
        >
          {days} {days === 1 ? "Day" : "Days"} · since the last league win
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
          {clockBody(viewed, effectiveNow)}
        </p>
      </div>
    </article>
  );
}
