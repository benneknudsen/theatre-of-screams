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
  const droughtBroken = isPresentDay || data.droughtBroken;

  // In present day (post_coventry), the 96-day drought has been broken by the 3–1 win over Coventry.
  // In the pre-match historical snapshot, the clock is frozen at Coventry kickoff (96 days, 23 hours).
  const units: ClockUnit[] = droughtBroken
    ? [
        { value: "00", label: "Days" },
        { value: "00", label: "Hours" },
        { value: "00", label: "Minutes" },
        { value: "00", label: "Seconds" },
      ]
    : [
        { value: "96", label: "Days" },
        { value: "23", label: "Hours" },
        { value: "00", label: "Minutes" },
        { value: "00", label: "Seconds" },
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
            00 Days · Sejrstørke brudt
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            Victory secured: Manchester United 3–1 Coventry City · Old Trafford · 5 December 2026.
          </p>
        </div>
      ) : (
        <div className="mt-6 border-t border-hairline pt-4">
          <p className="type-mono text-[0.6875rem] font-bold text-alarm">
            96 Days · Frozen at kickoff
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            Timer stopped at matchday 14 kickoff (5 Dec 2026 15:00 GMT). Previous win: 30 August 2026 (Ipswich Town 2–5 Manchester United).
          </p>
        </div>
      )}
    </article>
  );
}
