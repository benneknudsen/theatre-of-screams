import raw from "../data/simulation.json" with { type: "json" };
import { formatPublishedProbability } from "./probability-format.ts";
import { shortClubName } from "./season-facts.ts";
import { status, type Status } from "./status.ts";
import type {
  Simulation,
  SimulationModelReference,
} from "./simulation.ts";

/**
 * The paragraph under the archive cards is prose about the model itself, so its
 * numbers belong to the simulation output rather than to the component. Read
 * the JSON directly: `./simulation.ts` uses the `@/` alias, which the
 * `node --test` runner cannot resolve.
 */
const simulation = raw as Simulation;

export { formatPublishedProbability };

/**
 * The footnote/prose formatter: one underlying implementation with
 * `formatPublishedProbability`, so a published reference reads the same
 * in the methodology footnote as in the hero list — 48 → "48%",
 * 39.4 → "39.4%": a trailing ".0" is dropped.
 */
export const formatProbability = formatPublishedProbability;

/** 0.3 → "30%": the flattening is a share, not an already-scaled rate. */
function formatShare(value: number): string {
  return formatProbability(Math.round(value * 1000) / 10);
}

/** "Opta supercomputer" → "Opta"; the prose names the publisher, not the rig. */
function sourceName(name: string): string {
  return name.replace(/\s+supercomputer$/u, "");
}

/** "Opta publishes 39.4% and Sky Sports 48%", in reference order. */
function publishedForecasts(models: SimulationModelReference[]): string {
  const [first, ...rest] = models;

  return [
    `${sourceName(first.name)} publishes ${formatPublishedProbability(first.relegationProbability)}`,
    ...rest.map(
      (model) => `${sourceName(model.name)} ${formatPublishedProbability(model.relegationProbability)}`,
    ),
  ].join(" and ");
}

/**
 * The whole methodology footnote, every number read from the committed data.
 * The opponent uses the shared `shortClubName`: "Manchester City" is
 * "Man City" here too, never a bare "Manchester".
 */
export function modelProse(
  sim: Simulation = simulation,
  statusData: Status = status,
): string {
  const { flatten, halfLifeMatchdays } = sim.model.horizon;
  const throughGameweek = sim.snapshots.current.throughGameweek;
  const opponent = statusData.lastMatch
    ? shortClubName(statusData.lastMatch.opponent)
    : "kick-off";

  return [
    "Match statistics and standings are verified via the official Premier League API for the 2026/27 campaign.",
    `Relegation odds come from The Screams Model: a Poisson goal model fitted on this season and last, weighted half as heavily per ${halfLifeMatchdays} matchdays of age, and calibrated against the league average — ${throughGameweek} games carry little signal, so it keeps ${formatShare(flatten)} of the raw edge.`,
    `It gives ${formatProbability(sim.snapshots.previous.relegationProbability)} before ${opponent} and ${formatProbability(sim.snapshots.current.relegationProbability)} after.`,
    "The headline move is split in a fixed order — own result, then the bottom six, then the rest of the league — as an attribution, not three independent measurements, and each component carries roughly ±0.5 pp of simulation noise.",
    `Take this season's goals at face value and the same method says ${formatProbability(sim.variants.ratingsAtFaceValue)}; treat every club as equal and it says ${formatProbability(sim.variants.equalTeams)}.`,
    `${publishedForecasts(sim.references.models)}, both on ${sim.references.asOf} before Coventry.`,
    "Balance-sheet figures are from the club's audited FY2025 accounts; the revenue contraction is a modelled downside case, not club guidance.",
  ].join(" ");
}
