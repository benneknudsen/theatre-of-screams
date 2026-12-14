import copy from "../../docs/design/copy.en.json" with { type: "json" };
import { fillTemplate } from "./fill-template.ts";

export type AbyssScenario = "relegation" | "mitigation";

export interface LossCategory {
  id: string;
  label: string;
  values: Record<AbyssScenario, number>;
  detail: string;
}

/** One modelled line's audited values in £M, before label/detail copy. */
export interface PrincipalLossValues {
  id: string;
  values: Record<AbyssScenario, number>;
}

/**
 * The five audited modelled lines (issue #23): the single source every
 * scenario total is derived from. Relegation sums to 350 and mitigation
 * to 306, so the mitigation relief is 44 — computed below, never a
 * separate literal that can drift from the lines again.
 */
export const PRINCIPAL_LOSS_VALUES: readonly PrincipalLossValues[] = [
  { id: "kit", values: { relegation: 42, mitigation: 36 } },
  { id: "broadcast", values: { relegation: 150, mitigation: 132 } },
  { id: "merit", values: { relegation: 56, mitigation: 48 } },
  { id: "matchday", values: { relegation: 50, mitigation: 46 } },
  { id: "commercial", values: { relegation: 52, mitigation: 44 } },
];

/** The headline total of one scenario: the sum of its displayed lines. */
export function scenarioTotal(
  categories: readonly { values: Record<AbyssScenario, number> }[],
  scenario: AbyssScenario,
): number {
  return categories.reduce((total, category) => total + category.values[scenario], 0);
}

/** Scenario headlines, derived from the lines above (350 and 306). */
export const SCENARIO_TOTALS: Record<AbyssScenario, number> = {
  relegation: scenarioTotal(PRINCIPAL_LOSS_VALUES, "relegation"),
  mitigation: scenarioTotal(PRINCIPAL_LOSS_VALUES, "mitigation"),
};

/** Mitigation relief: relegation total minus mitigation total (44). */
export const MITIGATION_RELIEF =
  SCENARIO_TOTALS.relegation - SCENARIO_TOTALS.mitigation;

/**
 * The five modelled loss categories for the snapshot whose facts are
 * passed in, so the merit line names the position of the snapshot being
 * shown rather than always the present day.
 */
export function principalLossesFor(
  facts: Record<string, string>,
): LossCategory[] {
  const copyById: Record<string, { label: string; detail: string }> = {
    kit: {
      label: copy.finance.kit,
      detail: fillTemplate(copy.finance.kitBody, facts),
    },
    broadcast: {
      label: copy.finance.broadcast,
      detail: fillTemplate(copy.finance.broadcastBody, facts),
    },
    merit: {
      label: copy.finance.merit,
      detail: fillTemplate(copy.finance.meritBody, facts),
    },
    matchday: {
      label: copy.finance.matchday,
      detail: copy.finance.matchdayBody,
    },
    commercial: {
      label: copy.finance.commercial,
      detail: copy.finance.commercialBody,
    },
  };

  return PRINCIPAL_LOSS_VALUES.map(({ id, values }) => ({
    id,
    values,
    label: copyById[id].label,
    detail: copyById[id].detail,
  }));
}
