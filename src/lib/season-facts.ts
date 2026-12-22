import {
  ordinal,
  type FormEntry,
  type FormMatch,
  type ManagerRecord,
  type Status,
} from "./status.ts";
import { dropZoneCaption, safetyPhrase } from "./league-table.ts";
import {
  formatProbability,
  formatProbabilityPoints,
  roundProbability,
} from "./probability-format.ts";
import type { TrendIndicator } from "../types/snapshot.ts";
import { SCENARIO_TOTALS } from "./principal-losses.ts";

/**
 * Editorial downside case, not a feed fact. The exposure is modelled from the
 * club's audited FY2025 accounts, so it belongs in code rather than the
 * generated status file. The gross total is derived from the relegation
 * scenario total in `principal-losses.ts` (the sum of its four modelled
 * lines, #23), so there is one source for £308M; `exposureFor` nets off
 * any relief that still applies to the snapshot it is given.
 * `principal-losses.ts` is a leaf module (its only import is the
 * dependency-free `fill-template.ts`), so importing it here creates no
 * cycle.
 */
export const MODELLED_EXPOSURE_GROSS_MILLIONS = SCENARIO_TOTALS.relegation;

/** The gross modelled total, before any result relief. */
export function grossExposure(): string {
  return `£${MODELLED_EXPOSURE_GROSS_MILLIONS}M`;
}

/**
 * The one result that carries a modelled exposure relief, in £M. Relief is
 * not a property of the present day in general: it applies only while the
 * latest match is this exact fixture, so the next finished match drops it.
 */
export const RESULT_RELIEF = {
  gameweek: 14,
  opponent: "Coventry City",
  amount: 140,
};

function reliefForMatch(
  match: { gameweek: number; opponent: string } | null | undefined,
): number {
  return match &&
    match.gameweek === RESULT_RELIEF.gameweek &&
    match.opponent === RESULT_RELIEF.opponent
    ? RESULT_RELIEF.amount
    : 0;
}

export function applicableRelief(status: Status): number {
  return reliefForMatch(status.lastMatch);
}

/** Relief that still applies to one snapshot, from its own latest match. */
export function reliefFor(entry: FormEntry): number {
  return reliefForMatch(entry.lastFive[0]);
}

/** The relief line for one snapshot, from that snapshot's own latest match. */
export function reliefLabelFor(entry: FormEntry): string {
  const relief = reliefFor(entry);
  return relief > 0
    ? `↑ +£${relief}M Exposure Relief`
    : "No result relief from the latest match";
}

/**
 * The modelled exposure of one snapshot: the gross total less any relief
 * that still applies to that snapshot's latest match. The previous snapshot
 * at matchday 14 therefore reads £168M while the present day, one match
 * later, reads the gross £308M again.
 */
export function exposureFor(entry: FormEntry): string {
  return `£${MODELLED_EXPOSURE_GROSS_MILLIONS - reliefFor(entry)}M`;
}

/**
 * Points per game under the manager in charge, or null before the first
 * match in charge: dividing by zero matches must never surface as NaN.
 */
export function managerPpgFor(record: ManagerRecord): number | null {
  return record.matches > 0 ? record.points / record.matches : null;
}

/** The manager's points per game as text: "—" while no match is in charge. */
export function managerPpgLabel(record: ManagerRecord): string {
  const value = managerPpgFor(record);
  return value === null ? "—" : value.toFixed(2);
}

/**
 * The fixture that was next for the previous snapshot: the first fixture
 * after that snapshot's own latest played match. In a normal sequence
 * that is the match played since (`lastMatch`); after a postponed round
 * it is the still-upcoming fixture for the skipped round (`nextMatch`
 * when it names that round). When neither candidate is the round after
 * the previous snapshot's latest match the next fixture cannot be
 * derived safely from the snapshot, so there is none and the row hides
 * rather than naming an already-played match as "Next".
 */
export function previousNextMatch(status: Status): Status["lastMatch"] {
  const latest = status.form.previous.lastFive[0];
  if (!latest) return null;
  const expectedGameweek = latest.gameweek + 1;
  if (status.lastMatch?.gameweek === expectedGameweek) {
    return status.lastMatch;
  }
  if (status.nextMatch?.gameweek === expectedGameweek) {
    return status.nextMatch;
  }
  return null;
}

/**
 * Whether the fixture-polarity card has a "Next" match to show: in the
 * present day that is the upcoming fixture, in the baseline the fixture
 * derived for that snapshot by `previousNextMatch`.
 */
export function showNextFixture(status: Status, isPresentDay: boolean): boolean {
  return isPresentDay
    ? status.nextMatch !== null
    : previousNextMatch(status) !== null;
}

/**
 * Trend of the required pace against the previous snapshot. A falling
 * requirement is relief and points down; a rising requirement points up and
 * is never relief; an unchanged requirement is flat.
 */
export function requiredPaceTrend(
  requiredPpg: number,
  baseline: number,
): TrendIndicator {
  const delta = Math.round((requiredPpg - baseline) * 100) / 100;

  if (delta < 0) {
    return {
      direction: "down",
      value: `-${Math.abs(delta).toFixed(2)}`,
      label: "PPG Relief",
    };
  }
  if (delta > 0) {
    return {
      direction: "up",
      value: `+${delta.toFixed(2)}`,
      label: "PPG vs previous",
    };
  }
  return { direction: "flat", value: "0.00", label: "PPG vs previous" };
}

/**
 * Trend of the relegation probability against the previous snapshot. The
 * badge number is the difference between the two displayed percents —
 * `round1(current) − round1(previous)` when both sides are known — so it
 * always matches the gauge and the note by construction, and is flat
 * only when that displayed difference is 0.0. A flat trend reads
 * "unchanged", never a numeric zero. Without both sides the raw delta
 * rounded to one decimal is used.
 */
export function probabilityTrend(
  delta: number,
  label: string,
  currentProbability?: number,
  baselineProbability?: number,
): TrendIndicator {
  const displayedDelta =
    currentProbability !== undefined && baselineProbability !== undefined
      ? roundProbability(currentProbability) -
        roundProbability(baselineProbability)
      : roundProbability(delta);
  if (displayedDelta === 0) {
    return { direction: "flat", value: "unchanged", label };
  }
  return {
    direction: displayedDelta > 0 ? "up" : "down",
    value: formatProbabilityPoints(displayedDelta),
    label,
  };
}

/**
 * The note under the probability trend badge. A flat trend reads
 * "unchanged since matchday N" with no number, so it can never say the
 * probability fell from the very number the gauge still shows; otherwise
 * the baseline is quoted with the same one-decimal formatting the gauge
 * and badge use.
 */
export function probabilityTrendNote(
  trend: TrendIndicator,
  baselineProbability: number,
  previousGameweek: number,
): string {
  if (trend.direction === "flat") {
    return `unchanged since matchday ${previousGameweek}`;
  }
  const word = trend.direction === "up" ? "Up from" : "Down from";
  return `${word} ${formatProbability(baselineProbability)} at matchday ${previousGameweek}`;
}

export type StatRow = [string, string];

/**
 * Split the six scream-stat rows without touching their values: the four
 * observed facts (last result, points, conceded in the manager's last
 * three, season record) render apart from the two model projections
 * (simulated relegation chance, modelled exposure). Order inside each
 * group follows the input rows.
 */
export function groupScreamStats(rows: StatRow[]): {
  observed: StatRow[];
  modelled: StatRow[];
} {
  const observed: StatRow[] = [];
  const modelled: StatRow[] = [];
  rows.forEach((row, index) => {
    if (index === 3 || index === 5) modelled.push(row);
    else observed.push(row);
  });
  return { observed, modelled };
}

/** "2 W · 5 D · 7 L" from one snapshot's record. */
export function seasonRecord(entry: FormEntry): string {
  return `${entry.won} W · ${entry.drawn} D · ${entry.lost} L`;
}

/** The feed stores "3-1"; the page renders an en-dash. */
export function lastResultValue(score: string): string {
  return score.replace("-", "–");
}

/**
 * Home team first with an en-dash: the feed stores United's goals first, so
 * an away score is flipped ("2–1" for a 1–2 defeat at Crystal Palace).
 * This is the same orientation `ResultPhrases.score` uses for the archive
 * prose, so every sentence naming a result agrees with `lastResultLine`.
 */
export function homeFirstScore(match: {
  atHome: boolean;
  goalsFor: number | null;
  goalsAgainst: number | null;
}): string {
  const goalsFor = match.goalsFor ?? 0;
  const goalsAgainst = match.goalsAgainst ?? 0;
  return match.atHome
    ? `${goalsFor}–${goalsAgainst}`
    : `${goalsAgainst}–${goalsFor}`;
}

/** The last win's score, home team first (the feed stores United's goals first). */
export function lastWinScore(lastWin: NonNullable<FormEntry["lastWin"]>): string {
  const [goalsFor, goalsAgainst] = lastWin.score.split("-").map(Number);
  return homeFirstScore({ atHome: lastWin.atHome, goalsFor, goalsAgainst });
}

/**
 * The latest result as the scoreline is rendered everywhere else: home team
 * first, so an away score is flipped from United's perspective
 * ("Crystal Palace 2–1 Manchester United", not "1–2").
 */
export function lastResultLine(match: FormMatch): string {
  const score = homeFirstScore(match);
  return match.atHome
    ? `Manchester United ${score} ${match.opponent}`
    : `${match.opponent} ${score} Manchester United`;
}

export function lastResultLabel(
  match: Pick<FormMatch, "atHome" | "opponent">,
): string {
  return match.atHome
    ? "Last result, at Old Trafford"
    : `Last result, away at ${match.opponent}`;
}

const EXPLICIT_SHORT_NAMES: Record<string, string> = {
  // Stripping "City" would leave a bare "Manchester" colliding with
  // Manchester United; both Manchester clubs get unambiguous short forms.
  "Manchester City": "Man City",
  "Manchester United": "Manchester United",
};

/** "Ipswich Town" → "Ipswich", matching the prose's city-name style. */
export function shortClubName(club: string): string {
  return EXPLICIT_SHORT_NAMES[club] ?? club.replace(/\s+(Town|City)$/u, "");
}

/** "1 fixture" / "23 fixtures": singular only for exactly one fixture. */
export function fixtureCountLabel(count: number): string {
  return `${count} fixture${count === 1 ? "" : "s"}`;
}

/** The gameweek naming one snapshot, in a blank round too (never `played`). */
export function snapshotGameweek(status: Status, isPresentDay: boolean): number {
  return isPresentDay ? status.gameweek : status.previousGameweek;
}

/**
 * The manager benchmark gap, named after its sign: above the benchmark
 * reads "above", below reads "below", and level reads level — never a
 * negative number followed by the word "below".
 */
export function benchmarkGapLabel(managerPpg: number, benchmark: number): string {
  const gap = Math.round((managerPpg - benchmark) * 100) / 100;
  if (gap > 0) return `${gap.toFixed(2)} PPG above the benchmark`;
  if (gap < 0) return `${Math.abs(gap).toFixed(2)} PPG below the benchmark`;
  return "Level with the benchmark";
}

/** Median of a list of finite numbers; null when the list is empty. */
export function medianOf(values: readonly number[]): number | null {
  const numbers = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (numbers.length === 0) return null;
  const middle = Math.floor(numbers.length / 2);
  return numbers.length % 2 === 1
    ? numbers[middle]
    : (numbers[middle - 1] + numbers[middle]) / 2;
}

/**
 * The advisory rescue target derived from a simulation's 18th-place final
 * points: ceil(median(points) + 1). Synthetic arrays are the test surface;
 * `simulate-season.mjs` mirrors this exact formula.
 */
export function rescueTargetFromFinalPoints(
  finalPoints: readonly number[],
): { points: number; median: number; runs: number } | null {
  const median = medianOf(finalPoints);
  if (median === null) return null;
  return {
    points: Math.ceil(median + 1),
    median,
    runs: finalPoints.length,
  };
}

export interface RescuePath {
  /** Whether a forecast target exists for this snapshot/round. */
  hasForecast: boolean;
  target: number | null;
  points: number;
  played: number;
  /** max(0, target - points); null when the target is missing. */
  pointsNeeded: number | null;
  /** 38 - played, clamped at zero. */
  remainingMatches: number;
  /** pointsNeeded / remainingMatches rounded to 2 decimals; null if unavailable. */
  requiredPpg: number | null;
  /** points / played rounded to 2 decimals; null before a match is played. */
  currentPpg: number | null;
  /** Target already met (never a negative requirement). */
  targetReached: boolean;
  /** Needed more than 3 * remainingMatches (including no games left). */
  impossible: boolean;
}

function roundToHundredth(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * The path to the advisory rescue target, separate from the 40-point model
 * and the relegation probability. Guards: missing target (no guessed numbers),
 * zero remaining matches (no division), zero matches played (no division),
 * negative requirements (target reached -> 0), and impossible targets
 * (points needed greater than 3 * remaining matches).
 */
export function rescuePath(input: {
  target?: number | null;
  points: number;
  played: number;
  totalMatches?: number;
}): RescuePath {
  const totalMatches = input.totalMatches ?? 38;
  const remainingMatches = Math.max(0, totalMatches - input.played);
  const currentPpg =
    input.played > 0 ? roundToHundredth(input.points / input.played) : null;
  const target =
    typeof input.target === "number" && Number.isFinite(input.target)
      ? input.target
      : null;
  if (target === null) {
    return {
      hasForecast: false,
      target: null,
      points: input.points,
      played: input.played,
      pointsNeeded: null,
      remainingMatches,
      requiredPpg: null,
      currentPpg,
      targetReached: false,
      impossible: false,
    };
  }
  const rawNeeded = target - input.points;
  const pointsNeeded = Math.max(0, rawNeeded);
  const targetReached = rawNeeded <= 0;
  const impossible = pointsNeeded > 3 * remainingMatches;
  const requiredPpg =
    remainingMatches > 0
      ? roundToHundredth(pointsNeeded / remainingMatches)
      : null;
  return {
    hasForecast: true,
    target,
    points: input.points,
    played: input.played,
    pointsNeeded,
    remainingMatches,
    requiredPpg,
    currentPpg,
    targetReached,
    impossible,
  };
}

export interface SurvivalBlock {
  eyebrow: string;
  value: number;
  sentence: string | null;
}

/**
 * The "points still required" block of the survival mountain. While
 * fixtures remain it is unchanged; at season end there is nothing still
 * required, so it reads as a completed season instead — secured by the
 * margin when the target was reached, short by the gap when it was not.
 */
export function survivalBlock(input: {
  points: number;
  pointsNeeded: number;
  remainingFixtures: number;
  survivalTarget: number;
}): SurvivalBlock {
  if (input.remainingFixtures > 0) {
    return {
      eyebrow: "Points still required",
      value: input.pointsNeeded,
      sentence: null,
    };
  }
  const margin = input.points - input.survivalTarget;
  let sentence: string;
  if (margin > 0) {
    sentence = `Survival secured by ${margin} ${margin === 1 ? "point" : "points"}`;
  } else if (margin === 0) {
    sentence = `Survival secured · ${input.points} points meets the target`;
  } else {
    const short = -margin;
    sentence = `${short} ${short === 1 ? "point" : "points"} short of survival`;
  }
  return { eyebrow: "Season complete", value: input.points, sentence };
}

const SHORT_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export function lastWinLabel(lastWin: FormEntry["lastWin"]): string {
  if (!lastWin) return "Last three points: none yet";

  const venue = lastWin.atHome ? "at home to" : "away at";
  const date =
    lastWin.kickoff === null
      ? ""
      : `${SHORT_DATE.format(new Date(lastWin.kickoff))}, `;

  return `Last three points: ${date}${venue} ${shortClubName(lastWin.opponent)}`;
}

export function previousStats(
  form: FormEntry,
  relegation: string,
  exposure: string,
): StatRow[] {
  const lastWin = form.lastWin;

  return [
    [String(form.winlessRun), "League games without a win"],
    [lastWin ? lastWinScore(lastWin) : "—", lastWinLabel(lastWin)],
    [
      String(form.manager.firstThree.conceded),
      "Goals conceded in Pochettino's first three matches",
    ],
    [relegation, "Simulated chance of relegation"],
    [seasonRecord(form), `Season record after ${form.played} matches`],
    [exposure, "Modelled exposure"],
  ];
}

export function currentStats(
  form: FormEntry,
  relegation: string,
  exposure: string,
): StatRow[] {
  const latest = form.lastFive[0];

  return [
    [
      latest ? lastResultLine(latest) : "—",
      latest ? lastResultLabel(latest) : "Last result",
    ],
    [String(form.points), `Points on the board after ${form.played} matches`],
    [
      String(form.concededLastThree),
      "Goals conceded in Pochettino's last three matches",
    ],
    [relegation, "Simulated chance of relegation"],
    [seasonRecord(form), `Season record after ${form.played} matches`],
    [exposure, "Modelled exposure"],
  ];
}

interface ResultPhrases {
  /** Home team first, en-dash: an away score is flipped from United's. */
  score: string;
  /** "win over Coventry" / "defeat at Crystal Palace" — short club name. */
  archive: string;
  /** "beating Coventry City 3–1" / "losing 2–1 at Crystal Palace". */
  revalidation: string;
}

/**
 * The latest result as prose, for both sentences that describe it. `score`
 * in the feed is always from United's perspective, so the rendered line
 * puts the home team's goals first, as `lastResultLine` does for results.
 */
function resultPhrases(status: Status): ResultPhrases | null {
  const match = status.lastMatch;
  if (
    !match?.score ||
    match.goalsFor === null ||
    match.goalsAgainst === null
  ) {
    return null;
  }

  const score = homeFirstScore(match);
  const short = shortClubName(match.opponent);

  let archive: string;
  let revalidation: string;

  if (match.goalsFor > match.goalsAgainst) {
    archive = match.atHome ? `win over ${short}` : `win at ${short}`;
    revalidation = `beating ${match.opponent} ${score}`;
  } else if (match.goalsFor === match.goalsAgainst) {
    archive = `draw with ${short}`;
    revalidation = `drawing ${score} with ${match.opponent}`;
  } else {
    archive = match.atHome ? `defeat to ${short}` : `defeat at ${short}`;
    revalidation = match.atHome
      ? `losing ${score} to ${match.opponent}`
      : `losing ${score} at ${match.opponent}`;
  }

  return { score, archive, revalidation };
}

/** The present-day drop-zone sentence, every fact read from the pipeline. */
export function archiveSummary(status: Status): string {
  const result = resultPhrases(status);
  const belowRow = status.table.current.find((row) => row.position === 18);
  const safety = safetyPhrase({
    position: status.position,
    points: status.points,
    safetyPosition: status.safety.position,
    safetyTeam: shortClubName(status.safety.team),
    safetyPoints: status.safety.points,
    belowPosition: belowRow?.position,
    belowTeam: belowRow ? shortClubName(belowRow.club) : undefined,
    belowPoints: belowRow?.points,
  });
  const lead = result
    ? `The ${result.score} ${result.archive} leaves United`
    : "United are";

  return `${dropZoneCaption(status.gameweek)}. ${lead} ${ordinal(status.position)} on ${status.points} points, ${safety}.`;
}

export function revalidationAnnouncement(status: Status): string {
  const result = resultPhrases(status);
  const after = result ? ` after ${result.revalidation}` : "";

  return `Present-day snapshot revalidated. Manchester United sit ${ordinal(status.position)} with ${status.points} points${after}.`;
}
