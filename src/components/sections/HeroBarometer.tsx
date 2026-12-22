"use client";

import { useEffect, useRef, useState } from "react";
import copy from "../../../docs/design/copy.en.json";
import {
  formatProbability,
  formatProbabilityValue,
  formatPublishedProbability,
  modelReferences,
  previousSimulation,
  currentSimulation,
  simulation,
} from "@/lib/simulation";
import { copyFacts, fillTemplate } from "@/lib/copy-facts";
import { useSnapshot } from "@/context/SnapshotContext";
import {
  pointsNote,
  positionNote,
  simulationNote,
  viewedStatus,
} from "@/lib/match-notes";
import { probabilityTrendNote } from "@/lib/season-facts";
import { ordinal, status } from "@/lib/status";
import { trendTone } from "@/lib/trend-tone";
import { GAUGE_LABELS } from "@/lib/gauge-labels";
import { TrendBadge } from "@/components/ui/TrendBadge";
import type { TrendIndicator } from "@/types/snapshot";

const BASELINE_PROBABILITY = previousSimulation.relegationProbability;

const GAUGE_CENTER = 170;
const GAUGE_RADIUS = 143;
const GAUGE_INNER_RADIUS = 118;
const GAUGE_LABEL_RADIUS = 176;
const TICK_COUNT = 60;

const TICK_FRACTIONS = Array.from(
  { length: TICK_COUNT },
  (_, index) => index / TICK_COUNT,
);

function polarPoint(radius: number, fraction: number) {
  const angle = -Math.PI / 2 + fraction * Math.PI * 2;

  return {
    x: (GAUGE_CENTER + Math.cos(angle) * radius).toFixed(2),
    y: (GAUGE_CENTER + Math.sin(angle) * radius).toFixed(2),
  };
}

function GaugeLabel({ fraction, label }: { fraction: number; label: string }) {
  if (fraction === 0) {
    return (
      <text x={120} y={6} textAnchor="middle" fontSize={12} fontFamily="var(--font-mono)" fill="var(--text-secondary)">0</text>
    );
  }
  if (fraction === 1) {
    return (
      <text x={220} y={6} textAnchor="middle" fontSize={12} fontFamily="var(--font-mono)" fill="var(--text-secondary)">100%</text>
    );
  }
  if (fraction === 0.5) {
    return (
      <text x={170} y={343} textAnchor="middle" fontSize={12} fontFamily="var(--font-mono)" fill="var(--text-secondary)">50%</text>
    );
  }

  const point = polarPoint(GAUGE_LABEL_RADIUS, fraction);
  return (
    <text
      x={Number(point.x)}
      y={Number(point.y)}
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={12}
      fontFamily="var(--font-mono)"
      fill="var(--text-secondary)"
    >
      {label}
    </text>
  );
}

const TICKER_REPEATS = 6;

const COPY_FACTS = copyFacts(status, simulation);

function BreakingRibbon() {
  const { mode } = useSnapshot();
  const facts = copyFacts(status, simulation, "en-GB", undefined, undefined, mode);
  const items = (mode === "current" ? copy.ribbonPost : copy.ribbon).map(
    (item) => fillTemplate(item, facts),
  );

  return (
    <div
      className="breaking-ribbon"
      role="region"
      tabIndex={0}
      aria-label="Breaking archive headlines"
    >
      <div className="ticker-track">
        {Array.from({ length: TICKER_REPEATS }, (_, listIndex) => (
          <ul
            key={listIndex}
            className="ticker-list"
            aria-hidden={listIndex === 0 ? undefined : "true"}
          >
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

function Gauge({ probability }: { probability: number }) {
  const numberRef = useRef<SVGTSpanElement | null>(null);
  const previousRef = useRef(probability);
  const [initialProbability] = useState(() => probability);

  useEffect(() => {
    const node = numberRef.current;
    const previous = previousRef.current;
    previousRef.current = probability;

    if (!node) {
      return;
    }

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    // A hidden tab freezes requestAnimationFrame, which would leave the
    // gauge showing a stale number after a snapshot switch.
    if (previous === probability || prefersReducedMotion || document.hidden) {
      node.textContent = formatProbability(probability);
      return;
    }

    let frame = 0;
    const startedAt = performance.now();
    const duration = 380;

    const draw = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const value = previous + (probability - previous) * eased;
      node.textContent = formatProbability(value);

      if (progress < 1) {
        frame = requestAnimationFrame(draw);
      }
    };

    frame = requestAnimationFrame(draw);
    // Safety net: the number must end on the real value even if frames stall.
    const settle = window.setTimeout(() => {
      node.textContent = formatProbability(probability);
    }, duration + 80);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
    };
  }, [probability]);

  const activeFraction = probability / 100;
  const marker = polarPoint(GAUGE_RADIUS, activeFraction);

  return (
    <svg
      viewBox="0 0 340 340"
      role="img"
      aria-label={`Relegation probability gauge showing ${formatProbabilityValue(probability)} percent`}
      className="gauge-svg mt-3 w-full overflow-visible"
    >
      <circle
        cx={GAUGE_CENTER}
        cy={GAUGE_CENTER}
        r={GAUGE_RADIUS}
        fill="none"
        stroke="var(--track)"
        strokeWidth={2}
      />
      <circle
        cx={GAUGE_CENTER}
        cy={GAUGE_CENTER}
        r={GAUGE_INNER_RADIUS}
        fill="none"
        stroke="var(--border-hairline)"
        strokeWidth={1}
      />
      <circle
        cx={GAUGE_CENTER}
        cy={GAUGE_CENTER}
        r={GAUGE_RADIUS}
        fill="none"
        stroke="var(--accent-alarm)"
        strokeWidth={7}
        strokeLinecap="square"
        pathLength={100}
        transform={`rotate(-90 ${GAUGE_CENTER} ${GAUGE_CENTER})`}
        style={{
          strokeDasharray: `${probability} ${100 - probability}`,
          transition: "stroke-dasharray var(--duration-slow) var(--ease-enter)",
        }}
      />
      <g stroke="var(--text-primary)">
        {TICK_FRACTIONS.map((fraction, index) => {
          const major = index % 5 === 0;
          const midpoint = fraction === 0.5;
          const inner = polarPoint(midpoint ? 148 : major ? 154 : 158, fraction);
          const outer = polarPoint(midpoint ? 168 : 163, fraction);

          return (
            <line
              key={fraction}
              x1={inner.x}
              y1={inner.y}
              x2={outer.x}
              y2={outer.y}
              strokeWidth={midpoint ? 2.4 : major ? 1.6 : 0.8}
              style={{
                strokeOpacity: midpoint
                  ? 0.85
                  : fraction <= activeFraction
                    ? 0.75
                    : 0.18,
                transition:
                  "stroke-opacity var(--duration-slow) var(--ease-enter)",
              }}
            />
          );
        })}
      </g>
      {GAUGE_LABELS.map(({ fraction, label }) => (
        <GaugeLabel key={fraction} fraction={fraction} label={label} />
      ))}
      <circle
        cx={marker.x}
        cy={marker.y}
        r={5}
        fill="var(--bg-surface)"
        stroke="var(--accent-alarm)"
        strokeWidth={2}
        style={{
          transition:
            "cx var(--duration-slow) var(--ease-enter), cy var(--duration-slow) var(--ease-enter)",
        }}
      />
      <text
        x={GAUGE_CENTER}
        y={GAUGE_CENTER}
        dominantBaseline="central"
        textAnchor="middle"
        className="font-black tabular-nums"
        style={{
          fill: "var(--text-primary)",
          fontFamily: "var(--font-display)",
          fontSize: 56,
          fontWeight: 800,
          letterSpacing: 0,
        }}
      >
        <tspan ref={numberRef}>{formatProbability(initialProbability)}</tspan>
      </text>
    </svg>
  );
}

type StatTone = "default" | "alarm" | "gold" | "positive";

const STAT_TONE_CLASS: Record<StatTone, string> = {
  default: "text-ink",
  alarm: "text-alarm",
  gold: "text-gold",
  positive: "text-positive",
};

function StatBento({
  eyebrow,
  value,
  note,
  trend,
  tone = "default",
}: {
  eyebrow: string;
  value: string;
  note: string;
  trend?: TrendIndicator;
  tone?: StatTone;
}) {
  const toneClass = STAT_TONE_CLASS[tone];

  return (
    <article className="bento-card flex flex-col justify-between gap-6 p-5 sm:p-6 lg:flex-row lg:items-end">
      <p className="type-eyebrow">{eyebrow}</p>
      <div>
        <p className={`type-stat text-5xl tabular-nums ${toneClass}`}>{value}</p>
        {trend ? (
          <p className="mt-3">
            <TrendBadge
              trend={trend}
              tone={trendTone("current-position", trend.direction)}
            />
          </p>
        ) : null}
        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">{note}</p>
      </div>
    </article>
  );
}

export function HeroBarometer() {
  const { snapshot, data, isPresentDay } = useSnapshot();
  const [relegation, positionMetric, projectedMetric] = snapshot.metrics;
  const probability = Number.parseFloat(
    relegation?.value ?? String(BASELINE_PROBABILITY),
  );
  const relegationTrend = relegation?.trend;

  const position = ordinal(data.position);
  const points = String(data.points);
  const base = viewedStatus(status, isPresentDay);
  const safeRow = status.table.previous.find((row) => row.position === 17);
  const gap = safeRow
    ? safeRow.points - status.form.previous.points
    : status.safety.gap;
  const viewed = isPresentDay
    ? base
    : {
        ...base,
        pointsFromSafety: gap,
        safety: safeRow
          ? {
              position: safeRow.position,
              team: safeRow.club,
              points: safeRow.points,
              gap,
            }
          : status.safety,
      };

  return (
    <section
      id="section-collapse"
      aria-labelledby="collapse-title"
      className="relative scroll-mt-[var(--chrome-offset)] overflow-clip border-t border-hairline py-12 first:border-t-0 sm:py-16 min-[900px]:min-h-[calc(100svh-var(--chrome-offset))]"
    >
      <BreakingRibbon />

      <span
        aria-hidden="true"
        className="type-display pointer-events-none absolute top-[14%] right-[-6%] z-0 text-[min(44vw,38rem)] leading-[0.75] tracking-[-0.08em] text-[var(--watermark)] select-none"
      >
        {data.position}
      </span>

      <div className="relative z-[1] grid gap-10 min-[900px]:grid-cols-[minmax(0,1.18fr)_minmax(300px,0.82fr)] min-[900px]:items-center">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-hairline py-3 type-eyebrow">
            <span>{copy.hero.eyebrow}</span>
            <span>{fillTemplate(copy.hero.simulations, COPY_FACTS)}</span>
          </div>

          <h1
            id="collapse-title"
            className="type-display mt-7 max-w-none font-black text-[clamp(2.75rem,12vw,7.5rem)] tracking-[0.015em] text-ink sm:max-w-[9ch] sm:text-[clamp(3.6rem,7.8vw,7.5rem)]"
          >
            {copy.hero.title}
          </h1>

          <p className="type-editorial mt-6 max-w-[32ch] text-[clamp(1.35rem,2.2vw,2rem)] leading-[1.3] text-ink">
            {snapshot.heroLead}
          </p>

          <p className="mt-10 inline-flex items-center gap-3 text-ink-secondary type-eyebrow">
            <span aria-hidden="true" className="text-lg text-alarm">
              ↓
            </span>
            {copy.hero.scroll}
          </p>
        </div>

        <figure className="bento-card relative z-[1] mx-auto flex w-full max-w-[420px] flex-col p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 border-b border-hairline pb-3 type-eyebrow">
            <span>The Screams Model</span>
            <span>
              {isPresentDay
                ? `Matchday ${status.gameweek}`
                : `Matchday ${status.previousGameweek}`}
            </span>
          </div>

          <Gauge probability={probability} />

          <p className="mt-3 text-center text-xs tracking-[0.08em] text-ink-secondary type-mono">
            {copy.hero.probability}
          </p>

          {relegationTrend ? (
            <div className="mt-2 flex flex-col items-center gap-2 border-t border-hairline pt-4">
              <TrendBadge
                trend={relegationTrend}
                tone={trendTone("relegation-probability", relegationTrend.direction)}
              />
              <p className="text-center text-xs leading-relaxed text-ink-secondary type-mono">
                {probabilityTrendNote(
                  relegationTrend,
                  BASELINE_PROBABILITY,
                  status.previousGameweek,
                )}
              </p>
              {isPresentDay && simulation.round ? (
                <p className="text-center text-xs leading-relaxed text-ink-secondary type-mono">
                  {fillTemplate(simulation.round.bottom === null ? copy.hero.roundDecompositionNoBottom : copy.hero.roundDecomposition, COPY_FACTS)}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="mt-2 border-t border-hairline pt-4 text-center text-xs leading-relaxed text-ink-secondary type-mono">
              10,000 simulated seasons · seeded, so the number can be replayed
            </p>
          )}

          <div className="mt-4 border-t border-hairline pt-4">
            <p className="text-xs uppercase tracking-[0.18em] text-ink-tertiary type-mono">
              Reference · published supercomputers
            </p>
            <dl className="mt-2 flex items-baseline justify-between gap-3">
              {modelReferences.models.map((reference) => (
                <div key={reference.name} className="flex items-baseline gap-2">
                  <dt className="text-xs text-ink-secondary type-mono">
                    {reference.name.replace(" supercomputer", "")}
                  </dt>
                  <dd className="text-[0.8125rem] font-semibold tabular-nums text-ink type-mono">
                    {formatPublishedProbability(reference.relegationProbability)}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-xs leading-relaxed text-ink-tertiary">
              <a className="inline-flex min-h-11 items-center underline" href={modelReferences.url}>{fillTemplate(copy.hero.referenceDate, COPY_FACTS)}</a>
            </p>
          </div>
        </figure>
      </div>

      <div className="relative z-[1] mt-6 grid gap-4 sm:grid-cols-3">
        <StatBento
          eyebrow={isPresentDay ? "Current position" : "League position"}
          value={position}
          tone={isPresentDay ? "default" : "alarm"}
          trend={positionMetric?.trend}
          note={positionNote(viewed)}
        />
        <StatBento
          eyebrow="Points"
          value={points}
          tone="gold"
          note={pointsNote(viewed)}
        />
        <StatBento
          eyebrow={copy.hero.points}
          value={projectedMetric?.value ?? `${currentSimulation.expectedPoints.toFixed(1)} pts`}
          tone="default"
          note={simulationNote(
            isPresentDay ? currentSimulation : previousSimulation,
          )}
        />
      </div>
    </section>
  );
}
