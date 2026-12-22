"use client";

import copy from "../../../docs/design/copy.en.json";
import { useSnapshot } from "@/context/SnapshotContext";
import { ClockOfDespair } from "@/components/radar/ClockOfDespair";
import { SurvivalMountain } from "@/components/radar/SurvivalMountain";
import { copyFacts, fillTemplate } from "@/lib/copy-facts";
import {
  benchmarkGapLabel,
  managerPpgFor,
  managerPpgLabel,
  showNextFixture,
} from "@/lib/season-facts";
import { simulation } from "@/lib/simulation";
import { status } from "@/lib/status";
import { BENCHMARK_MAX, benchmarkAxisTicks } from "@/lib/chart-axis";

const ELITE_BENCHMARK = 1.8;
const RELEGATION_BENCHMARK = 0.9;

// The manager's record is derived in the pipeline from the first gameweek
// in charge (status.manager); each snapshot carries its own, so the
// benchmark moves with the feed instead of a literal in this component.
const COPY_FACTS = copyFacts(status, simulation);

type BenchmarkTone = "alarm" | "gold" | "neutral";

const BENCHMARK_FILL: Record<BenchmarkTone, string> = {
  alarm: "var(--accent-alarm)",
  gold: "var(--accent-gold)",
  neutral: "var(--text-tertiary)",
};

function BenchmarkBar({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: BenchmarkTone;
}) {
  const ratio = Math.min(1, value / BENCHMARK_MAX);

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-ink-secondary">{label}</span>
        <span className="type-mono text-sm font-bold text-ink tabular-nums">
          {value.toFixed(2)}
        </span>
      </div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[var(--track)]">
        <div
          className="h-full origin-left rounded-full"
          style={{
            width: `${ratio * 100}%`,
            background: BENCHMARK_FILL[tone],
          }}
        />
      </div>
    </div>
  );
}

function ManagerBenchmark({ className }: { className?: string }) {
  const { mode } = useSnapshot();
  const record =
    mode === "current" ? status.manager : status.form.previous.manager;
  const managerPpg = managerPpgFor(record);
  const gapLabel =
    managerPpg === null ? null : benchmarkGapLabel(managerPpg, ELITE_BENCHMARK);

  return (
    <article
      className={`bento-card flex flex-col p-6 sm:p-8 ${className ?? ""}`}
    >
      <p className="type-eyebrow">Manager Crisis Benchmark</p>
      <h3 className="mt-3 text-3xl text-ink">
        {managerPpgLabel(record)}{" "}
        <span className="text-ink-tertiary">vs</span>{" "}
        {ELITE_BENCHMARK.toFixed(2)}
      </h3>
      <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
        Pochettino&apos;s {record.matches} matches in charge — {record.points}{" "}
        {record.points === 1 ? "point" : "points"}, {record.conceded} conceded —
        against the historical Premier League benchmark curve.
      </p>

      <div className="mt-6">
        <div className="grid gap-4">
          <BenchmarkBar
            label="Pochettino · points per game"
            value={managerPpg ?? 0}
            tone="alarm"
          />
          <BenchmarkBar
            label="PL elite benchmark"
            value={ELITE_BENCHMARK}
            tone="gold"
          />
          <BenchmarkBar
            label="Relegation pace"
            value={RELEGATION_BENCHMARK}
            tone="neutral"
          />
        </div>
        <div className="mt-2 grid grid-flow-col auto-cols-max justify-between type-mono text-xs text-ink-secondary">
          {benchmarkAxisTicks().map((tick) => (
            <span key={tick}>{tick}</span>
          ))}
        </div>
        <p className="mt-1.5 type-mono text-xs text-ink-secondary">
          Points per game · shared 0–2.0 scale
        </p>
      </div>

      <p className="mt-auto border-t border-hairline pt-4 text-sm leading-relaxed text-ink-secondary">
        {gapLabel === null ? (
          <>
            <span className="font-bold text-alarm tabular-nums">—</span> No
            matches in charge yet — no benchmark gap yet. The gap between
            survival and freefall.
          </>
        ) : (
          <>
            <span className="font-bold text-alarm tabular-nums">
              {gapLabel}
            </span>{" "}
            The gap between survival and freefall.
          </>
        )}
      </p>
    </article>
  );
}

function FixtureRow({
  label,
  result,
  venue,
  tag,
}: {
  label: string;
  result: string;
  venue: string;
  tag: string;
}) {
  return (
    <div className="grid grid-cols-[64px_1fr] gap-4 border-t border-hairline py-4">
      <span className="type-eyebrow text-alarm">{label}</span>
      <div>
        <span className="block font-semibold text-ink">{result}</span>
        <span className="mt-1 block text-sm text-ink-secondary">{venue}</span>
        <span className="mt-1 block text-xs text-ink-tertiary type-mono">
          {tag}
        </span>
      </div>
    </div>
  );
}

function FixturePolarity({ className }: { className?: string }) {
  const { data, isPresentDay } = useSnapshot();
  const block = isPresentDay ? copy.snapshots.current : copy.snapshots.previous;
  const fixtures = Object.fromEntries(
    Object.entries(block).map(([key, value]) => [
      key,
      fillTemplate(value, COPY_FACTS),
    ]),
  ) as Record<keyof typeof block, string>;

  const riskTone = isPresentDay
    ? "border-[var(--accent-gold)] text-gold"
    : "border-[var(--accent-alarm)] text-alarm";

  return (
    <article
      className={`bento-card flex flex-col p-6 sm:p-8 ${className ?? ""}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="type-eyebrow">Risk profile</p>
          <h3 className="mt-3 text-3xl text-ink">Fixture Polarity</h3>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold whitespace-nowrap type-mono ${riskTone}`}
        >
          <span aria-hidden="true">●</span>
          {isPresentDay ? "Elevated" : "Critical"}
        </span>
      </div>

      <div className="mt-6">
        <FixtureRow
          label="Last"
          result={data.lastResult}
          venue={fixtures.lastVenue}
          tag={fixtures.lastTag}
        />
        {showNextFixture(status, isPresentDay) ? (
          <FixtureRow
            label="Next"
            result={fixtures.nextResult}
            venue={fixtures.nextVenue}
            tag={fixtures.nextTag}
          />
        ) : null}
      </div>
    </article>
  );
}

export function CrisisRadar() {
  const { snapshot } = useSnapshot();
  const watermark = snapshot.metrics[0]?.value ?? "—";

  return (
    <section
      id="section-radar"
      aria-labelledby="radar-title"
      className="relative scroll-mt-[var(--chrome-offset)] overflow-clip border-t border-hairline py-16 sm:py-24"
    >
      <span
        aria-hidden="true"
        className="type-display pointer-events-none absolute -top-4 -right-4 z-0 text-[min(22vw,18rem)] leading-[0.75] tracking-[-0.06em] text-[var(--watermark)] select-none"
      >
        {watermark}
      </span>

      <header className="relative z-[1] mb-10 max-w-3xl sm:mb-14">
        <p className="type-eyebrow">§02 Crisis Radar</p>
        <h2
          id="radar-title"
          className="type-section mt-3 text-ink [text-wrap:balance]"
        >
          The Mechanics of Freefall
        </h2>
        <p className="mt-5 max-w-[58ch] text-base leading-relaxed text-ink-secondary sm:text-lg">
          Four readings from the wreckage: time, trajectory, precedent and what
          comes next.
        </p>
      </header>

      <div className="relative z-[1] grid gap-4 lg:grid-cols-12">
        <ClockOfDespair className="lg:col-span-5" />
        <SurvivalMountain className="lg:col-span-7" />
        <ManagerBenchmark className="lg:col-span-7" />
        <FixturePolarity className="lg:col-span-5" />
      </div>
    </section>
  );
}
