import raw from "../data/simulation.json" with { type: "json" };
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

/** 48 → "48%", 39.4 → "39.4%": a whole number gets no decimal point. */
export function formatProbability(value: number): string {
  return `${Number.isInteger(value) ? value : value.toFixed(1)}%`;
}

/** 0.3 → "30%": the flattening is a share, not an already-scaled rate. */
function formatShare(value: number): string {
  return formatProbability(Math.round(value * 100));
}

/** "Opta supercomputer" → "Opta"; the prose names the publisher, not the rig. */
function sourceName(name: string): string {
  return name.replace(/\s+supercomputer$/u, "");
}

/**
 * The prose short name comes from the one shared source in
 * `season-facts.ts` (`shortClubName`), so both Manchester clubs keep
 * their unambiguous forms here too: "Manchester City" → "Man City",
 * never a bare "Manchester" colliding with United.
 */

/** "Opta publishes 39.4% and Sky Sports 48%", in reference order. */
function publishedForecasts(models: SimulationModelReference[]): string {
  const [first, ...rest] = models;

  return [
    `${sourceName(first.name)} publishes ${formatProbability(first.relegationProbability)}`,
    ...rest.map(
      (model) => `${sourceName(model.name)} ${formatProbability(model.relegationProbability)}`,
    ),
  ].join(" and ");
}

/** The whole methodology footnote, every number read from the committed data. */
export function modelProse(
  sim: Simulation = simulation,
  statusData: Status = status,
): string {
  const before = Math.round(sim.snapshots.previous.relegationProbability);
  const after = Math.round(sim.snapshots.current.relegationProbability);
  const { flatten, halfLifeMatchdays } = sim.model.horizon;
  const throughGameweek = sim.snapshots.current.throughGameweek;
  const opponent = statusData.lastMatch
    ? shortClubName(statusData.lastMatch.opponent)
    : "kick-off";

  return [
    "Match statistics, standings and squad records are verified via the official Premier League API for the 2026/27 campaign.",
    `Relegation odds come from The Screams Model: a Poisson goal model fitted on this season and last, weighted half as heavily per ${halfLifeMatchdays} matchdays of age, and calibrated against the league average — ${throughGameweek} games carry little signal, so it keeps ${formatShare(flatten)} of the raw edge.`,
    `It gives ${formatProbability(before)} before ${opponent} and ${formatProbability(after)} after.`,
    `Take this season's goals at face value and the same method says ${formatProbability(sim.variants.ratingsAtFaceValue)}; treat every club as equal and it says ${formatProbability(sim.variants.equalTeams)}.`,
    `${publishedForecasts(sim.references.models)}, both before kick-off.`,
    "Balance-sheet figures are from the club's audited FY2025 accounts; the revenue contraction is a modelled downside case, not club guidance.",
  ].join(" ");
}
