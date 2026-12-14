import { roundProbability } from "./probability-format.ts";
import type { SimulationRound } from "./simulation.ts";

/**
 * The matchday decomposition of the headline move, in percentage points:
 * `own` (United's result that round), `bottom` (the other bottom-six
 * fixtures) and `rest` (the rest of the league), in that fixed attribution
 * order. `scripts/simulate-season.mjs` mirrors the arithmetic below when it
 * writes the `round` block — the script cannot import TypeScript — so the
 * fixture tests here pin the rounding contract both sides share.
 */

const MINUS = "−";

export interface RoundDecompositionInput {
  previousGameweek: number;
  currentGameweek: number;
  previousProbability: number;
  ownProbability: number;
  ownAndBottomProbability: number;
  currentProbability: number;
  bottomClubs: SimulationRound["bottomClubs"];
  /** United's fixture was actually played in the current round. */
  unitedFixturePlayed: boolean;
  /** A bottom-club fixture other than United's own was played that round. */
  bottomFixturesPlayed: boolean;
}

function tenths(value: number): number {
  return Math.round(value * 10);
}

function fromTenths(value: number): number {
  return value === 0 ? 0 : value / 10;
}

/**
 * The three components for one round, or null when there is nothing honest
 * to attribute: no previous played round (season opening) or United's
 * fixture that round not played (postponed). `own` and `bottom` are rounded
 * to one decimal and `rest` absorbs the residue, so the components always
 * sum exactly to the displayed delta. With no other bottom fixture played
 * the bottom step adds nothing and is reported as null rather than a
 * measured 0.0, with `rest` absorbing the whole remainder.
 */
export function decomposeRoundProbabilities(
  input: RoundDecompositionInput,
): SimulationRound | null {
  if (input.previousGameweek < 1 || !input.unitedFixturePlayed) return null;

  const previousTenths = tenths(input.previousProbability);
  const currentTenths = tenths(input.currentProbability);
  const ownTenths = tenths(input.ownProbability) - previousTenths;
  const deltaTenths = currentTenths - previousTenths;

  const bottomTenths = input.bottomFixturesPlayed
    ? tenths(input.ownAndBottomProbability) - tenths(input.ownProbability)
    : null;
  const restTenths = deltaTenths - ownTenths - (bottomTenths ?? 0);

  return {
    previousGameweek: input.previousGameweek,
    currentGameweek: input.currentGameweek,
    previousProbability: fromTenths(previousTenths),
    currentProbability: fromTenths(currentTenths),
    own: fromTenths(ownTenths),
    bottom: bottomTenths === null ? null : fromTenths(bottomTenths),
    rest: fromTenths(restTenths),
    bottomClubs: input.bottomClubs.map((club) => ({ ...club })),
  };
}

/** The displayed move of the round, in tenths of a percentage point. */
export function roundDeltaTenths(round: SimulationRound): number {
  return tenths(round.currentProbability) - tenths(round.previousProbability);
}

/** `own + bottom + rest` in tenths; an absent bottom step counts as zero. */
export function roundComponentsTenths(round: SimulationRound): number {
  return tenths(round.own) + tenths(round.bottom ?? 0) + tenths(round.rest);
}

/** The invariant the page relies on: the components sum to the delta. */
export function roundSumsToDelta(round: SimulationRound): boolean {
  return roundComponentsTenths(round) === roundDeltaTenths(round);
}

/**
 * A component as the page shows it: `+8.3 pp`, `−7.9 pp`, and `0.0 pp` for
 * anything that rounds to zero — never `-0.0`.
 */
export function formatPercentagePoints(value: number): string {
  const rounded = roundProbability(value);
  if (rounded === 0) return "0.0 pp";
  return rounded > 0
    ? `+${rounded.toFixed(1)} pp`
    : `${MINUS}${Math.abs(rounded).toFixed(1)} pp`;
}
