import { formatGoalDifference } from "./league-table.ts";
import { formatProbability } from "./model-facts.ts";
import { exposureFor, homeFirstScore, shortClubName } from "./season-facts.ts";
import type { SnapshotMode } from "../types/snapshot.ts";
import type { FormEntry, Status } from "./status.ts";
import type { Simulation, SimulationSnapshot } from "./simulation.ts";
import type { SquadData } from "./squad.ts";

const UNITED = "Manchester United";

/** "2.1" — one decimal is enough for a per-match rate. */
function formatRate(value: number): string {
  return value.toFixed(1);
}

/** "1 point" / "4 points" — digits, so the highlighter catches the number. */
function pointCount(value: number): string {
  return `${value} point${value === 1 ? "" : "s"}`;
}

/** "1 league game" / "4 league games" — same reason as `pointCount`. */
function leagueGames(count: number): string {
  return `${count} league game${count === 1 ? "" : "s"}`;
}

/**
 * Every fact reads from exactly one snapshot. The archive toggles between a
 * matchday-13 baseline and the present day, and a sentence must never borrow
 * last week's points or next week's result.
 */
function formFor(status: Status, mode: SnapshotMode): FormEntry {
  return mode === "previous" ? status.form.previous : status.form.current;
}

function tableFor(status: Status, mode: SnapshotMode) {
  return mode === "previous" ? status.table.previous : status.table.current;
}

function snapshotFor(
  simulation: Simulation,
  mode: SnapshotMode,
): SimulationSnapshot {
  return mode === "previous"
    ? simulation.snapshots.previous
    : simulation.snapshots.current;
}

/**
 * Squad facts describe the present-day player feed. There is no squad snapshot
 * for matchday 13, so the pre-match view omits them rather than pairing a
 * current-season figure with an older table.
 *
 * A missing entity means the feed failed and the pipeline wrote zeros, so the
 * sentence is dropped: "0 big chances missed" would be an invented fact.
 */
function bigChancesFact(
  form: FormEntry,
  squad: SquadData,
  mode: SnapshotMode,
): string | null {
  if (mode !== "current") return null;
  if (squad.entities?.big_chances_missed !== "ok") return null;

  const missed = squad.players.reduce(
    (total, player) => total + player.bigChancesMissed,
    0,
  );
  const perMatch = form.played > 0 ? missed / form.played : 0;

  return `${missed} big chances missed — ${formatRate(perMatch)} a match, and counting.`;
}

/**
 * The model's own bookends. Treating every club as equal raises the drop risk,
 * which says United are rated above the average club — the absurd part.
 *
 * The equal-teams variant belongs to the present-day run, so the pre-match view
 * states only the snapshot's own probability and cutoff.
 */
function modelFact(simulation: Simulation, mode: SnapshotMode): string {
  const snapshot = snapshotFor(simulation, mode);

  if (mode === "previous") {
    return `${formatProbability(snapshot.relegationProbability)} to go down from ${snapshot.pointsAtCutoff} points at matchday ${snapshot.throughGameweek}.`;
  }

  const equal = formatProbability(simulation.variants.equalTeams);

  return `${formatProbability(snapshot.relegationProbability)} to go down; ${equal} if every club were exactly average.`;
}

function pointsFact(
  form: FormEntry,
  simulation: Simulation,
  mode: SnapshotMode,
): string {
  const expected = Math.round(snapshotFor(simulation, mode).expectedPoints);

  return `${form.points} points banked; the model still expects ${expected} by May.`;
}

function concededFact(form: FormEntry): string {
  const perMatch = form.played > 0 ? form.goalsAgainst / form.played : 0;

  return `${formatRate(perMatch)} goals conceded a match; the defence is a rumour.`;
}

/** The club immediately above United, with the goal difference that separates them. */
function neighbourFact(status: Status, mode: SnapshotMode): string | null {
  const table = tableFor(status, mode);
  const united = table.find((row) => row.club === UNITED);
  if (!united) return null;

  const above = table.find((row) => row.position === united.position - 1);
  if (!above) return null;

  const gap = above.points - united.points;
  const standing =
    gap >= 0
      ? `${pointCount(gap)} behind ${above.club}`
      : `${pointCount(-gap)} clear of ${above.club}`;

  return `${standing}; goal difference ${formatGoalDifference(united.goalDifference)} to ${formatGoalDifference(above.goalDifference)}.`;
}

function exposureFact(status: Status, mode: SnapshotMode): string {
  const exposure = exposureFor(formFor(status, mode));

  return `${exposure} is the modelled cost of relegation. The archive keeps the receipt.`;
}

/**
 * The winless run and the result that followed it. `winlessRun` counts back
 * from the latest match, so it is zero right after a win: in that case the run
 * the win broke is the previous snapshot's count. Every branch still opens
 * with a number, including the "no run at all" case.
 */
function winlessFact(status: Status, mode: SnapshotMode): string | null {
  const form = formFor(status, mode);
  const latest = form.lastFive[0];
  if (!latest) return null;

  const score = homeFirstScore(latest);
  const venue = latest.atHome ? "at home to" : "away at";
  const opponent = shortClubName(latest.opponent);
  const result = `${score} ${venue} ${opponent}`;

  if (form.winlessRun > 0) {
    return `${leagueGames(form.winlessRun)} without a win, the latest a ${result}.`;
  }

  // Only the present-day snapshot has a form entry behind it to attribute the
  // broken run to; the matchday-13 snapshot is the oldest one the feed keeps.
  const brokenRun =
    mode === "current" ? status.form.previous.winlessRun : 0;
  if (brokenRun > 0) {
    return `${leagueGames(brokenRun)} without a win, then a ${result}.`;
  }

  return `${leagueGames(0)} without a win; a ${result} kept it that way.`;
}

/**
 * The absurdity index: wry sentences, each opening with a number derived from
 * the committed pipeline data. `mode` selects the snapshot, so the matchday-13
 * view never states a result that had not been played. Nothing here is
 * hand-written fact — mutating `status`, `simulation` or `squad` changes the
 * sentence it feeds.
 */
export function absurdFacts(
  status: Status,
  simulation: Simulation,
  squad: SquadData,
  mode: SnapshotMode,
): string[] {
  const form = formFor(status, mode);

  return [
    bigChancesFact(form, squad, mode),
    modelFact(simulation, mode),
    pointsFact(form, simulation, mode),
    concededFact(form),
    neighbourFact(status, mode),
    exposureFact(status, mode),
    winlessFact(status, mode),
  ].filter((fact): fact is string => fact !== null);
}
