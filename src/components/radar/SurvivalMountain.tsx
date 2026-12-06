"use client";

import type { CSSProperties } from "react";
import { useSnapshot } from "@/context/SnapshotContext";
import { TrendBadge } from "@/components/ui/TrendBadge";

const CHART_WIDTH = 560;
const MAX_PPG = 1.5;
const CHART_SCALE = CHART_WIDTH / MAX_PPG;
const BASELINE_REQUIRED_PPG = 1.28;

const LABEL_STYLE: CSSProperties = {
  fill: "var(--text-secondary)",
  fontFamily: "var(--font-mono)",
  fontSize: 11,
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
  fontSize: 9,
};

function barStyle(ratio: number): CSSProperties {
  return {
    transformBox: "fill-box",
    transformOrigin: "left center",
    transform: `scaleX(${ratio})`,
    transition: "transform var(--duration-base) var(--ease-enter)",
  };
}

function formatPpg(value: number) {
  return value.toFixed(2);
}

export function SurvivalMountain({ className }: { className?: string }) {
  const { data, isPresentDay } = useSnapshot();
  const {
    currentPpg,
    requiredPpg,
    pointsNeeded,
    remainingFixtures,
    survivalTarget,
  } = data;

  const currentRatio = Math.min(1, currentPpg / MAX_PPG);
  const requiredRatio = Math.min(1, requiredPpg / MAX_PPG);
  const relief = Math.abs(BASELINE_REQUIRED_PPG - requiredPpg).toFixed(2);

  return (
    <article
      className={`bento-card flex flex-col p-6 sm:p-8 ${className ?? ""}`}
    >
      <p className="type-eyebrow">The 40-Point Mountain</p>
      <h3 className="mt-3 text-3xl text-ink">Pace Against Survival</h3>
      <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
        Current output against the pace needed from the remaining{" "}
        {remainingFixtures} fixtures.
      </p>

      {isPresentDay ? (
        <p className="mt-4">
          <TrendBadge
            trend={{
              direction: "down",
              value: `-${relief}`,
              label: "PPG Relief",
            }}
          />
        </p>
      ) : null}

      <svg
        viewBox={`0 0 ${CHART_WIDTH} 220`}
        role="img"
        aria-label={`${formatPpg(currentPpg)} current points per game versus ${formatPpg(requiredPpg)} required points per game`}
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
          {formatPpg(requiredPpg)} PPG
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
          x={1 * CHART_SCALE}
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
          <p className="type-eyebrow">Points still required</p>
          <p className="type-stat mt-1 text-4xl text-gold tabular-nums">
            {pointsNeeded}
          </p>
        </div>
        <div className="text-right">
          <p className="type-eyebrow">Fixtures left</p>
          <p className="type-mono mt-1 text-sm text-ink tabular-nums">
            {remainingFixtures} · Target {survivalTarget}
          </p>
        </div>
      </div>
    </article>
  );
}
