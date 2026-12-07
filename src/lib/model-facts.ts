import raw from "../data/simulation.json" with { type: "json" };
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
 * Club suffixes the prose may drop. Prose only — tables and result lines keep
 * the full name from the feed.
 */
const CLUB_SUFFIXES = [
  "City",
  "United",
  "Town",
  "Rovers",
  "Albion",
  "Wanderers",
  "Forest",
] as const;

/**
 * "Coventry City" → "Coventry", "Nottingham Forest" → "Nottingham", but
 * "Arsenal" stays "Arsenal". Prose only; never use this for a result line.
 */
function shortOpponent(name: string): string {
  const suffix = CLUB_SUFFIXES.find((candidate) =>
    name.endsWith(` ${candidate}`),
  );

  return suffix ? name.slice(0, name.length - suffix.length - 1) : name;
}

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
  const throughGameweek = sim.snapshots.previous.throughGameweek;
  const opponent = statusData.lastMatch
    ? shortOpponent(statusData.lastMatch.opponent)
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
