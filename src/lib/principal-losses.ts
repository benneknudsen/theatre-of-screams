import copy from "../../docs/design/copy.en.json" with { type: "json" };
import { fillTemplate } from "./copy-facts.ts";

export type AbyssScenario = "relegation" | "mitigation";

export interface LossCategory {
  id: string;
  label: string;
  values: Record<AbyssScenario, number>;
  detail: string;
}

/**
 * The five modelled loss categories for the snapshot whose facts are
 * passed in, so the merit line names the position of the snapshot being
 * shown rather than always the present day.
 */
export function principalLossesFor(
  facts: Record<string, string>,
): LossCategory[] {
  return [
    {
      id: "kit",
      label: copy.finance.kit,
      values: { relegation: 42, mitigation: 36 },
      detail: fillTemplate(copy.finance.kitBody, facts),
    },
    {
      id: "broadcast",
      label: copy.finance.broadcast,
      values: { relegation: 150, mitigation: 132 },
      detail: fillTemplate(copy.finance.broadcastBody, facts),
    },
    {
      id: "merit",
      label: copy.finance.merit,
      values: { relegation: 56, mitigation: 48 },
      detail: fillTemplate(copy.finance.meritBody, facts),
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
}
