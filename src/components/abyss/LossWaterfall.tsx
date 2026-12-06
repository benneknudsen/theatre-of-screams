import copy from "../../../docs/design/copy.en.json";

export type AbyssScenario = "relegation" | "mitigation";

export interface LossCategory {
  id: string;
  label: string;
  values: Record<AbyssScenario, number>;
  detail: string;
}

export const ABSOLUTE_SCALE_MILLIONS = 150;

export const PRINCIPAL_LOSSES: LossCategory[] = [
  {
    id: "kit",
    label: copy.finance.kit,
    values: { relegation: 42, mitigation: 36 },
    detail: copy.finance.kitBody,
  },
  {
    id: "broadcast",
    label: copy.finance.broadcast,
    values: { relegation: 150, mitigation: 132 },
    detail: copy.finance.broadcastBody,
  },
  {
    id: "merit",
    label: copy.finance.merit,
    values: { relegation: 56, mitigation: 48 },
    detail: copy.finance.meritBody,
  },
  {
    id: "matchday",
    label: copy.finance.matchday,
    values: { relegation: 50, mitigation: 46 },
    detail: copy.finance.matchdayBody,
  },
  {
    id: "commercial",
    label: copy.finance.commercial,
    values: { relegation: 52, mitigation: 44 },
    detail: copy.finance.commercialBody,
  },
];

export const SCENARIO_TOTALS: Record<AbyssScenario, number> = {
  relegation: 350,
  mitigation: 250,
};

export const COVENTRY_RELIEF = 140;

export function scenarioValue(category: LossCategory, scenario: AbyssScenario) {
  return category.values[scenario];
}

export function formatMillions(value: number) {
  return `\u2212\u00a3${Math.round(value)}M`;
}

export function formatFullMillions(value: number) {
  return `\u2212\u00a3${Math.round(value * 1_000_000).toLocaleString("en-GB")}`;
}

export function formatRelief(value: number) {
  return `+\u00a3${Math.round(value)}M`;
}

export function LossWaterfall({
  categories,
  scenario,
}: {
  categories: LossCategory[];
  scenario: AbyssScenario;
}) {
  return (
    <div className="mt-8 border border-[var(--audit-border)] bg-[var(--audit-surface)] p-5 sm:p-6">
      <h3 className="type-mono text-[0.6875rem] text-[var(--audit-secondary)]">
        {copy.finance.chartLabel}
      </h3>

      <div
        role="img"
        aria-label="Five categories of projected revenue losses"
        className="mt-6 grid gap-4"
      >
        {categories.map((category) => {
          const value = scenarioValue(category, scenario);
          const scale = Math.min(1, Math.abs(value) / ABSOLUTE_SCALE_MILLIONS);
          const fill =
            category.id === "broadcast"
              ? "var(--audit-gold)"
              : "var(--audit-alarm)";

          return (
            <div
              key={category.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 md:grid-cols-[minmax(120px,0.75fr)_minmax(160px,2fr)_90px]"
            >
              <span className="text-sm leading-snug text-[var(--audit-secondary)] md:col-start-1 md:row-start-1">
                {category.label}
              </span>
              <div
                aria-hidden="true"
                className="col-span-2 row-start-2 h-2.5 overflow-hidden bg-[var(--audit-track)] md:col-span-1 md:col-start-2 md:row-start-1"
              >
                <div
                  className="h-full w-full origin-left motion-safe:transition-transform motion-safe:duration-[var(--duration-slow)] motion-safe:ease-[var(--ease-enter)]"
                  style={{
                    transform: `scaleX(${scale})`,
                    background: fill,
                  }}
                />
              </div>
              <span className="justify-self-end text-right text-sm font-bold text-[var(--audit-text)] tabular-nums type-mono md:col-start-3 md:row-start-1">
                {formatMillions(value)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
