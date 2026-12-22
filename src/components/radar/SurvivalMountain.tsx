"use client";

import { copyFacts, fillTemplate } from "@/lib/copy-facts";
import { simulation } from "@/lib/simulation";
import copy from "../../../docs/design/copy.en.json";
import { status } from "@/lib/status";
import type { CSSProperties } from "react";
import { useSnapshot } from "@/context/SnapshotContext";
import { TrendBadge } from "@/components/ui/TrendBadge";
import {
  fixtureCountLabel,
  requiredPaceTrend,
  rescuePath,
  survivalBlock,
} from "@/lib/season-facts";

const CHART_WIDTH = 560;
const MAX_PPG = 1.5;
const CHART_SCALE = CHART_WIDTH / MAX_PPG;

const LABEL_STYLE: CSSProperties = {
  fill: "var(--text-secondary)",
  fontFamily: "var(--font-mono)",
  fontSize: 12,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
};

const VALUE_STYLE: CSSProperties = {
  ...LABEL_STYLE,
  fill: "var(--text-primary)",
  fontWeight: 700,
  textTransform: "none",
};

const AXIS_STYLE: CSSProperties = {
  fill: "var(--text-tertiary)",
  fontFamily: "var(--font-mono)",
  fontSize: 12,
};

function barStyle(ratio: number): CSSProperties {
  return {
    transformBox: "fill-box",
    transformOrigin: "left center",
    transform: `scaleX(${ratio})`,
    transition: "transform var(--duration-base) var(--ease-enter)",
  };
}

function formatPpg(value: number | null) {
  return value === null ? "—" : value.toFixed(2);
}

export function SurvivalMountain({ className }: { className?: string }) {
  const { data, isPresentDay, mode } = useSnapshot();
  const {
    currentPpg,
    played,
    requiredPpg,
    pointsNeeded,
    remainingFixtures,
    survivalTarget,
  } = data;

  const currentRatio =
    currentPpg === null ? 0 : Math.min(1, currentPpg / MAX_PPG);
  const requiredRatio =
    requiredPpg === null ? 0 : Math.min(1, requiredPpg / MAX_PPG);
  const previous = status.form.previous;
  const baseline = rescuePath({
    target: simulation.snapshots.previous.rescueTarget?.points,
    points: previous.points,
    played: previous.played,
  }).requiredPpg;
  const paceTrend =
    requiredPpg === null || baseline === null
      ? { direction: "flat" as const, value: "—", label: "No fixtures remaining" }
      : requiredPaceTrend(requiredPpg, baseline);
  const requiredLabel = requiredPpg === null ? "—" : `${formatPpg(requiredPpg)} PPG`;
  const requiredAria =
    requiredPpg === null
      ? "no required pace available"
      : `${formatPpg(requiredPpg)} required points per game`;
  const paceTone =
    paceTrend.direction === "down"
      ? "positive"
      : paceTrend.direction === "up"
        ? "negative"
        : "neutral";
  const survival =
    survivalTarget !== null && pointsNeeded !== null
      ? survivalBlock({
          points: data.points,
          pointsNeeded,
          remainingFixtures,
          survivalTarget,
        })
      : null;
  const facts = copyFacts(status, simulation, "en-GB", undefined, undefined, mode);

  return (
    <article
      className={`bento-card flex flex-col p-6 sm:p-8 ${className ?? ""}`}
    >
      <p className="type-eyebrow">The Survival Mountain</p>
      <h3 className="mt-3 text-3xl text-ink">Pace Against Survival</h3>
      <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
        {remainingFixtures > 0
          ? survivalTarget !== null
            ? `Current output against the advisory pace needed from the remaining ${fixtureCountLabel(remainingFixtures)}.`
            : "No forecast is available for this round, so no advisory pace is shown."
          : `The season is complete · ${played + remainingFixtures} fixtures played.`}
      </p>

      {isPresentDay ? (
        <p className="mt-4 flex flex-wrap items-center gap-2">
          <TrendBadge trend={paceTrend} tone={paceTone} />
          {baseline !== null && requiredPpg !== null && <span className="text-xs">{copy.history.previousPace} · {formatPpg(baseline)} PPG</span>}
        </p>
      ) : null}

      <svg
        viewBox={`0 0 ${CHART_WIDTH} 220`}
        role="img"
        aria-label={`${formatPpg(currentPpg)} current points per game versus ${requiredAria}`}
        className="mt-6 w-full"
      >
        <text x="0" y="20" style={LABEL_STYLE}>
          Current pace
        </text>
        <text x={CHART_WIDTH} y="20" textAnchor="end" style={VALUE_STYLE}>
          {formatPpg(currentPpg)} PPG
        </text>
        <rect
          x="0"
          y="38"
          width={CHART_WIDTH}
          height="22"
          fill="var(--track)"
        />
        <rect
          x="0"
          y="38"
          width={CHART_WIDTH}
          height="22"
          fill="var(--accent-alarm)"
          style={barStyle(currentRatio)}
        />

        <text x="0" y="108" style={LABEL_STYLE}>
          Required pace
        </text>
        <text x={CHART_WIDTH} y="108" textAnchor="end" style={VALUE_STYLE}>
          {requiredLabel}
        </text>
        <rect
          x="0"
          y="126"
          width={CHART_WIDTH}
          height="22"
          fill="var(--track)"
        />
        <rect
          x="0"
          y="126"
          width={CHART_WIDTH}
          height="22"
          fill="var(--accent-gold)"
          style={barStyle(requiredRatio)}
        />

        <text x="0" y="184" style={AXIS_STYLE}>
          0
        </text>
        <text
          x={0.5 * CHART_SCALE}
          y="184"
          textAnchor="middle"
          style={AXIS_STYLE}
        >
          0.5
        </text>
        <text
          x={CHART_SCALE}
          y="184"
          textAnchor="middle"
          style={AXIS_STYLE}
        >
          1.0
        </text>
        <text
          x={CHART_WIDTH}
          y="184"
          textAnchor="end"
          style={AXIS_STYLE}
        >
          1.5
        </text>
        <text x="0" y="210" style={AXIS_STYLE}>
          Points per game
        </text>
      </svg>

      <div className="mt-4 flex items-end justify-between gap-4 border-t border-hairline pt-4">
        <div>
          {survival ? (
            <>
              <p className="type-eyebrow">{survival.eyebrow}</p>
              <p className="type-stat mt-1 text-4xl text-gold tabular-nums">
                {survival.value}
              </p>
              {survival.sentence ? (
                <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
                  {survival.sentence}
                </p>
              ) : null}
            </>
          ) : (
            <p className="max-w-[34ch] text-sm leading-relaxed text-ink-secondary">
              {copy.screams.rescueMissing}
            </p>
          )}
        </div>
        <div className="text-right">
          <p className="type-eyebrow">Fixtures left</p>
          <p className="type-mono mt-1 text-sm text-ink tabular-nums">
            {survivalTarget !== null
              ? `${remainingFixtures} · Target ${survivalTarget}`
              : remainingFixtures}
          </p>
        </div>
      </div>
    {survivalTarget !== null ? (
      <a className="mt-4 flex min-h-11 items-center text-sm underline" href="https://www.premierleague.com/en/news/3932287">{fillTemplate(copy.history.target, facts)}</a>
    ) : null}
    </article>
  );
}
