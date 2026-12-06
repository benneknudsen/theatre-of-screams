"use client";

import { useSnapshot } from "@/context/SnapshotContext";

interface ClockUnit {
  value: string;
  label: string;
}

function ClockPills({ units }: { units: ClockUnit[] }) {
  return (
    <div className="mt-8 grid grid-cols-4 gap-2 sm:gap-3">
      {units.map((unit) => (
        <div
          key={unit.label}
          className="rounded-[12px] bg-[var(--bg-surface-elevated)] px-2 py-4 text-center"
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

export function ClockOfDespair({ className }: { className?: string }) {
  const { data, isPresentDay } = useSnapshot();
  const lastWin = data.lastWin;
  const droughtBroken = isPresentDay || data.droughtBroken;

  // Frozen snapshot: last league win was 30 Aug 2026, 16:30 BST (Man Utd 5–2 Ipswich Town).
  // The matchday 14 fixture kicked off 5 Dec 2026, 16:35 GMT — 97 days, 1 hour and 5 minutes later.
  const FROZEN = { days: "97", hours: "01", minutes: "05", seconds: "00" };

  const units: ClockUnit[] = droughtBroken
    ? [
        { value: "00", label: "Days" },
        { value: "00", label: "Hours" },
        { value: "00", label: "Minutes" },
        { value: "00", label: "Seconds" },
      ]
    : [
        { value: FROZEN.days, label: "Days" },
        { value: FROZEN.hours, label: "Hours" },
        { value: FROZEN.minutes, label: "Minutes" },
        { value: FROZEN.seconds, label: "Seconds" },
      ];

  return (
    <article
      className={`bento-card flex flex-col p-6 sm:p-8 ${className ?? ""}`}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="type-eyebrow">
          {droughtBroken
            ? "Status · Victory secured"
            : "Status · Frozen at Coventry kickoff"}
        </p>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[0.625rem] font-bold tracking-wider uppercase type-mono ${
            droughtBroken
              ? "border-positive text-positive"
              : "border-alarm text-alarm"
          }`}
        >
          <span aria-hidden="true">●</span>
          {droughtBroken ? "Drought broken" : "Clock frozen"}
        </span>
      </div>

      <h3 className="mt-3 text-3xl text-ink">
        {droughtBroken ? "Drought Broken" : "Clock of Despair"}
      </h3>

      <ClockPills units={units} />

      {droughtBroken ? (
        <div className="mt-6 border-t border-hairline pt-4">
          <p className="type-mono text-[0.6875rem] font-bold text-positive">
            00 Days · Drought broken
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            Victory secured: Manchester United {lastWin?.score ?? "3–1"} {lastWin?.opponent ?? "Coventry City"} · {lastWin?.venue ?? "Old Trafford"} · 5 December 2026, 16:35 GMT.
          </p>
        </div>
      ) : (
        <div className="mt-6 border-t border-hairline pt-4">
          <p className="type-mono text-[0.6875rem] font-bold text-alarm">
            97 Days · Clock frozen at kickoff
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            Stopped at the matchday 14 kickoff (5 Dec 2026, 16:35 GMT). Previous league win: 30 August 2026, Manchester United 5–2 Ipswich Town at Old Trafford.
          </p>
        </div>
      )}
    </article>
  );
}
