"use client";

import { useEffect, useState } from "react";
import { useSnapshot } from "@/context/SnapshotContext";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const LAST_WIN_TIME = "T17:30:00Z";

interface ClockUnit {
  value: string;
  label: string;
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function formatDay(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);

  if (!year || !month || !day) {
    return iso;
  }

  return `${day} ${MONTHS[month - 1]} ${year}`;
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
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    if (isPresentDay) {
      return;
    }

    const tick = () => setNow(Date.now());
    const timeout = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 1000);

    return () => {
      window.clearTimeout(timeout);
      window.clearInterval(interval);
    };
  }, [isPresentDay]);

  const lastWin = data.lastWin;
  const droughtBroken = isPresentDay || data.droughtBroken;

  let units: ClockUnit[];

  if (droughtBroken) {
    units = [
      { value: "00", label: "Days" },
      { value: "00", label: "Hours" },
      { value: "00", label: "Minutes" },
      { value: "00", label: "Seconds" },
    ];
  } else if (now === null || !lastWin) {
    units = [
      { value: "—", label: "Days" },
      { value: "—", label: "Hours" },
      { value: "—", label: "Minutes" },
      { value: "—", label: "Seconds" },
    ];
  } else {
    const startedAt = Date.parse(`${lastWin.date}${LAST_WIN_TIME}`);
    const totalSeconds = Math.floor(Math.max(0, now - startedAt) / 1000);
    const days = Math.floor(totalSeconds / 86_400);
    const hours = Math.floor((totalSeconds % 86_400) / 3_600);
    const minutes = Math.floor((totalSeconds % 3_600) / 60);
    const seconds = totalSeconds % 60;

    units = [
      { value: String(days), label: "Days" },
      { value: pad(hours), label: "Hours" },
      { value: pad(minutes), label: "Minutes" },
      { value: pad(seconds), label: "Seconds" },
    ];
  }

  return (
    <article
      className={`bento-card flex flex-col p-6 sm:p-8 ${className ?? ""}`}
    >
      <p className="type-eyebrow">
        {droughtBroken
          ? "Status · Victory secured"
          : "Time since the last league victory"}
      </p>
      <h3 className="mt-3 text-3xl text-ink">
        {droughtBroken ? "Drought Broken" : "Clock of Despair"}
      </h3>

      <ClockPills units={units} />

      {droughtBroken && lastWin ? (
        <div className="mt-6 border-t border-hairline pt-4">
          <p className="type-mono text-[0.6875rem] font-bold text-positive">
            00 Days · Drought broken
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            Victory secured: Manchester United {lastWin.score} {lastWin.opponent}{" "}
            · {lastWin.venue}
          </p>
        </div>
      ) : lastWin ? (
        <p className="mt-6 border-t border-hairline pt-4 text-sm text-ink-secondary">
          {formatDay(lastWin.date)} · Manchester United {lastWin.score}{" "}
          {lastWin.opponent}
        </p>
      ) : null}
    </article>
  );
}
