import {
  bottomPhrase,
  safetyPhrase as safetyStandingPhrase,
} from "./league-table.ts";
import {
  exposureFor,
  fixtureCountLabel,
  previousNextMatch,
  reliefFor,
  reliefLabelFor,
} from "./season-facts.ts";
import {
  SCENARIO_TOTALS,
  type AbyssScenario,
} from "./principal-losses.ts";
import { ordinal, type FormEntry, type Status } from "./status.ts";
import { formatProbabilityValue } from "./probability-format.ts";
import {
  formatPercentagePoints,
  roundDeltaTenths,
} from "./round-decomposition.ts";
import type { Simulation } from "./simulation.ts";

/**
 * Every placeholder value a copy template may use, derived from the
 * generated status and simulation so a finished match rewrites the prose
 * with it. Unprefixed keys describe the current snapshot;
 * `previous`-prefixed keys describe the snapshot before the latest match,
 * read from that snapshot's own form entry and table. No JSX lives here:
 * components resolve their strings with `fillTemplate`.
 */

const SURVIVAL_TARGET = 40;
const TOTAL_FIXTURES = 38;
const SEASON_COMPLETE = `The season is complete · ${TOTAL_FIXTURES} fixtures played`;
const MS_PER_DAY = 86_400_000;

const LONG_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

const KICKOFF_DATE = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  // The feed's kick-off labels are British local time (BST in summer).
  timeZone: "Europe/London",
});

function formatLongDate(epochMs: number | null): string {
  return epochMs === null ? "" : LONG_DATE.format(new Date(epochMs));
}

function formatKickoff(epochMs: number | null): string {
  return epochMs === null ? "" : KICKOFF_DATE.format(new Date(epochMs));
}

interface MatchLike {
  opponent: string;
  atHome: boolean;
  goalsFor: number | null;
  goalsAgainst: number | null;
}

type OutcomeWord = "win" | "draw" | "defeat";

function outcomeWord(match: MatchLike | null): OutcomeWord {
  if (!match || match.goalsFor === null || match.goalsAgainst === null) {
    return "defeat";
  }
  if (match.goalsFor > match.goalsAgainst) return "win";
  if (match.goalsFor === match.goalsAgainst) return "draw";
  return "defeat";
}

/** Home team first with an en-dash; the feed stores United's goals first. */
function homeFirstScore(match: MatchLike | null): string {
  if (!match || match.goalsFor === null || match.goalsAgainst === null) {
    return "";
  }
  return match.atHome
    ? `${match.goalsFor}–${match.goalsAgainst}`
    : `${match.goalsAgainst}–${match.goalsFor}`;
}

function venueLabel(match: MatchLike | null): string {
  if (!match) return "";
  return match.atHome ? "Old Trafford" : `away at ${match.opponent}`;
}

function resultPhrase(match: MatchLike | null): string {
  if (!match) return "";
  const outcome = outcomeWord(match);
  if (outcome === "win") {
    return match.atHome
      ? `win over ${match.opponent}`
      : `win at ${match.opponent}`;
  }
  if (outcome === "draw") {
    return `draw with ${match.opponent}`;
  }
  return match.atHome
    ? `defeat to ${match.opponent}`
    : `defeat at ${match.opponent}`;
}

function resultLine(match: MatchLike | null): string {
  if (!match) return "";
  const score = homeFirstScore(match);
  return match.atHome
    ? `Manchester United ${score} ${match.opponent}`
    : `${match.opponent} ${score} Manchester United`;
}

function nextResultLine(match: MatchLike | null): string {
  if (!match) return "";
  return match.atHome
    ? `Manchester United v ${match.opponent}`
    : `${match.opponent} v Manchester United`;
}

function outcomeTag(outcome: OutcomeWord): string {
  if (outcome === "win") return "Victory secured";
  if (outcome === "draw") return "Points shared";
  return "Another defeat";
}

function gapLabel(gap: number): string {
  return gap === 1 ? "point from safety" : "points from safety";
}

function recordOf(entry: FormEntry): string {
  return `${entry.won} W · ${entry.drawn} D · ${entry.lost} L · ${entry.goalsFor} GF · ${entry.goalsAgainst} GA`;
}

function ppg(points: number, played: number): number {
  return played > 0 ? points / played : 0;
}

function requiredPpg(points: number, played: number): number | null {
  const remaining = TOTAL_FIXTURES - played;
  return remaining > 0
    ? Math.max(0, SURVIVAL_TARGET - points) / remaining
    : null;
}

function mountainBody(remainingFixtures: number): string {
  return remainingFixtures > 0
    ? `Current output against the pace needed from the remaining ${fixtureCountLabel(remainingFixtures)}.`
    : `${SEASON_COMPLETE}.`;
}

function lastWinMatch(entry: FormEntry): MatchLike | null {
  const lastWin = entry.lastWin;
  if (!lastWin) return null;
  const [goalsFor, goalsAgainst] = lastWin.score.split("-").map(Number);
  return {
    opponent: lastWin.opponent,
    atHome: lastWin.atHome,
    goalsFor,
    goalsAgainst,
  };
}

function lastWinLineOf(entry: FormEntry): string {
  const match = lastWinMatch(entry);
  if (!match) return "";
  return `${resultLine(match)} · ${match.atHome ? "Old Trafford" : "away"}`;
}

function wonLatest(entry: FormEntry): boolean {
  const latest = entry.lastFive[0];
  return Boolean(latest && entry.lastWin?.gameweek === latest.gameweek);
}

function droughtDaysOf(entry: FormEntry, reference: string): number {
  const kickoff = entry.lastWin?.kickoff;
  if (kickoff == null) return 0;
  const elapsed = Date.parse(reference) - kickoff;
  return elapsed > 0 ? Math.floor(elapsed / MS_PER_DAY) : 0;
}

export { fillTemplate } from "./fill-template.ts";

/**
 * The facts for one displayed Abyss scenario (#23): `modelledExposureTotal`
 * is the selected scenario's own total — the sum of the five lines shown
 * for that scenario — never the static relegation/gross total. Any copy
 * quoting the modelled total must be filled with this, not the
 * scenario-free facts, so the footnote cannot contradict the cards above
 * it when mitigation is selected.
 */
export function scenarioFacts(
  facts: Record<string, string>,
  scenario: AbyssScenario,
): Record<string, string> {
  return {
    ...facts,
    modelledExposureTotal:
      scenario === "mitigation"
        ? facts.mitigationTotal
        : facts.relegationTotal,
  };
}

export function copyFacts(
  status: Status,
  simulation: Simulation,
): Record<string, string> {
  const current = status.form.current;
  const previous = status.form.previous;
  const lastMatch = status.lastMatch;
  const nextMatch = status.nextMatch;
  const previousLatest = previous.lastFive[0] ?? null;

  const safetyRow = status.table.previous.find((row) => row.position === 17);
  const previousGap = safetyRow
    ? Math.max(0, safetyRow.points - previous.points)
    : status.safety.gap;
  const previousSafetyTeam = safetyRow?.club ?? status.safety.team;
  const previousSafetyPosition = ordinal(safetyRow?.position ?? status.safety.position);
  const belowRow = status.table.current.find((row) => row.position === 18);
  const previousBelowRow = status.table.previous.find(
    (row) => row.position === 18,
  );
  const previousSafetyPhrase = safetyStandingPhrase({
    position: previous.position,
    points: previous.points,
    safetyPosition: safetyRow?.position ?? status.safety.position,
    safetyTeam: previousSafetyTeam,
    safetyPoints: safetyRow?.points ?? status.safety.points,
    belowPosition: previousBelowRow?.position,
    belowTeam: previousBelowRow?.club,
    belowPoints: previousBelowRow?.points,
  });

  const bottomRow = status.table.current.at(-1);

  const reliefAmount = reliefFor(current);
  const previousReliefAmount = reliefFor(previous);

  const currentPpgValue = ppg(status.points, status.played);
  const previousPpgValue = ppg(previous.points, previous.played);
  const requiredPpgValue = requiredPpg(status.points, status.played);
  const previousRequiredPpgValue = requiredPpg(
    previous.points,
    previous.played,
  );
  const paceDiff =
    requiredPpgValue === null || previousRequiredPpgValue === null
      ? 0
      : requiredPpgValue - previousRequiredPpgValue;
  const round = simulation.round;
  const remainingFixturesValue = Math.max(0, TOTAL_FIXTURES - status.played);
  const previousRemainingFixturesValue = Math.max(
    0,
    TOTAL_FIXTURES - previous.played,
  );
  const delta = simulation.delta;

  const previousNext = previousNextMatch(status);
  // The baseline clock freezes at the kick-off of the fixture after the
  // previous snapshot's latest played match (`previousNext`), not at the
  // current last match: at a blank round the nominal previous gameweek
  // is ahead of the latest match actually played, and freezing at the
  // later last match would run the baseline clock a round too long.
  const freezeReference = previousNext?.kickoff
    ? new Date(previousNext.kickoff).toISOString()
    : lastMatch?.kickoff
      ? new Date(lastMatch.kickoff).toISOString()
      : status.updatedAt;

  const lastOutcome = outcomeWord(lastMatch);
  const nextKickoff = formatKickoff(nextMatch?.kickoff ?? null);
  const previousNextKickoff = formatKickoff(previousNext?.kickoff ?? null);
  // No latest previous match (the season's first match): there is no
  // outcome to name, so the outcome is none and its tag is neutral
  // rather than a defeat the snapshot never played.
  const previousOutcome: OutcomeWord | null = !previousLatest
    ? null
    : previousLatest.outcome === "W"
      ? "win"
      : previousLatest.outcome === "D"
        ? "draw"
        : "defeat";

  const relegationTotal = `£${SCENARIO_TOTALS.relegation}M`;

  return {
    gameweek: String(status.gameweek),
    previousGameweek: String(status.previousGameweek),

    position: String(status.position),
    ordinalPosition: ordinal(status.position),
    positionMove:
      status.position < previous.position
        ? "Up to"
        : status.position > previous.position
          ? "Down to"
          : "Still",
    points: String(status.points),
    played: String(status.played),
    record: recordOf(current),
    goalsFor: String(status.goalsFor),
    goalsAgainst: String(status.goalsAgainst),

    gap: String(status.safety.gap),
    gapLabel: gapLabel(status.safety.gap),
    safetyTeam: status.safety.team,
    safetyPosition: ordinal(status.safety.position),

    lastOpponent: lastMatch?.opponent ?? "",
    lastScore: homeFirstScore(lastMatch),
    lastVenue: venueLabel(lastMatch),
    lastOutcome,
    lastTag: outcomeTag(lastOutcome),
    lastResultPhrase: resultPhrase(lastMatch),
    lastResultLine: resultLine(lastMatch),
    lastMatchDate: formatLongDate(lastMatch?.kickoff ?? null),

    nextOpponent: nextMatch?.opponent ?? "",
    nextVenue: venueLabel(nextMatch),
    nextKickoff,
    nextTag: nextKickoff,
    nextResultLine: nextResultLine(nextMatch),

    remainingFixtures: String(remainingFixturesValue),
    requiredPpg: requiredPpgValue === null ? "—" : requiredPpgValue.toFixed(2),
    // Full pace sentences, so the season-complete case can replace the
    // sentence instead of rendering a pace from 0 fixtures (AC54).
    requiredPaceLine:
      remainingFixturesValue > 0 && requiredPpgValue !== null
        ? `Required survival pace: ${requiredPpgValue.toFixed(2)} PPG from ${fixtureCountLabel(remainingFixturesValue)}`
        : SEASON_COMPLETE,
    currentMountainBody: mountainBody(remainingFixturesValue),
    currentPpg: currentPpgValue.toFixed(2),
    projectedPoints: String(Math.round(currentPpgValue * TOTAL_FIXTURES)),

    probability: formatProbabilityValue(
      simulation.snapshots.current.relegationProbability,
    ),
    previousProbability: formatProbabilityValue(
      simulation.snapshots.previous.relegationProbability,
    ),
    oddsTrend: `${delta < 0 ? "↓" : delta > 0 ? "↑" : "—"} ${delta > 0 ? "+" : ""}${delta.toFixed(1)}% Relegation Odds`,
    // The round decomposition, empty when there is no round to attribute
    // so the hero line degrades away instead of naming a residue.
    roundGameweek: round ? String(round.currentGameweek) : "",
    roundOwn: round ? formatPercentagePoints(round.own) : "",
    roundBottom:
      round && round.bottom !== null
        ? formatPercentagePoints(round.bottom)
        : "",
    roundRest: round ? formatPercentagePoints(round.rest) : "",
    roundDelta: round
      ? formatPercentagePoints(roundDeltaTenths(round) / 10)
      : "",
    paceTrend: `${paceDiff < 0 ? "↓" : paceDiff > 0 ? "↑" : "—"} ${paceDiff > 0 ? "+" : ""}${paceDiff.toFixed(2)} PPG required pace`,

    relief: `£${reliefAmount}M`,
    reliefLabel: reliefLabelFor(current),
    exposure: exposureFor(current),
    safetyPhrase: safetyStandingPhrase({
      position: status.position,
      points: status.points,
      safetyPosition: status.safety.position,
      safetyTeam: status.safety.team,
      safetyPoints: status.safety.points,
      belowPosition: belowRow?.position,
      belowTeam: belowRow?.club,
      belowPoints: belowRow?.points,
    }),
    previousSafetyPhrase,
    survivalTarget: String(SURVIVAL_TARGET),

    bottomTeam: bottomRow?.club ?? "",
    bottomPosition: String(bottomRow?.position ?? ""),
    bottomGap: String(
      Math.max(0, status.points - (bottomRow?.points ?? status.points)),
    ),

    winlessRun: String(current.winlessRun),
    lastWinDate: formatLongDate(current.lastWin?.kickoff ?? null),
    lastWinOpponent: current.lastWin?.opponent ?? "",
    lastWinScore: homeFirstScore(lastWinMatch(current)),
    lastWinLine: lastWinLineOf(current),

    concededLastThree: String(current.concededLastThree),
    managerMatches: String(status.manager.matches),
    managerPoints: String(status.manager.points),
    managerConceded: String(status.manager.conceded),
    firstThreePoints: String(status.manager.firstThree.points),
    firstThreeConceded: String(status.manager.firstThree.conceded),

    droughtDays: String(droughtDaysOf(current, status.updatedAt)),
    droughtTag: wonLatest(current) ? "Victory secured" : "Clock running",

    scenario: "selected scenario",

    previousPosition: String(previous.position),
    previousOrdinalPosition: ordinal(previous.position),
    previousPoints: String(previous.points),
    previousPlayed: String(previous.played),
    previousRecord: recordOf(previous),
    previousGoalsFor: String(previous.goalsFor),
    previousGoalsAgainst: String(previous.goalsAgainst),

    previousGap: String(previousGap),
    previousGapLabel: gapLabel(previousGap),
    previousSafetyTeam,
    previousSafetyPosition,

    previousLastOpponent: previousLatest?.opponent ?? "",
    previousLastScore: homeFirstScore(previousLatest),
    previousLastVenue: venueLabel(previousLatest),
    previousLastOutcome: previousOutcome ?? "none",
    previousLastTag:
      previousOutcome === null
        ? "No previous matchday yet"
        : outcomeTag(previousOutcome),
    previousLastResultPhrase: previousLatest
      ? resultPhrase(previousLatest)
      : "No previous matchday yet",
    previousLastResultLine: resultLine(previousLatest),

    previousNextOpponent: previousNext?.opponent ?? "",
    previousNextVenue: venueLabel(previousNext),
    previousNextKickoff,
    previousNextTag: previousNextKickoff,
    previousNextResultLine: nextResultLine(previousNext),

    previousRemainingFixtures: String(previousRemainingFixturesValue),
    previousRequiredPpg:
      previousRequiredPpgValue === null
        ? "—"
        : previousRequiredPpgValue.toFixed(2),
    previousMountainBody: mountainBody(previousRemainingFixturesValue),
    previousCurrentPpg: previousPpgValue.toFixed(2),
    previousProjectedPoints: String(
      Math.round(previousPpgValue * TOTAL_FIXTURES),
    ),

    previousRelief: `£${previousReliefAmount}M`,
    previousReliefLabel: reliefLabelFor(previous),
    previousExposure: exposureFor(previous),

    previousBottomPhrase: bottomPhrase(status.table.previous, previous.points),

    previousWinlessRun: String(previous.winlessRun),
    previousLastWinDate: formatLongDate(previous.lastWin?.kickoff ?? null),
    previousLastWinOpponent: previous.lastWin?.opponent ?? "",
    previousLastWinScore: homeFirstScore(lastWinMatch(previous)),
    previousLastWinLine: lastWinLineOf(previous),

    previousConcededLastThree: String(previous.concededLastThree),
    previousManagerMatches: String(previous.manager.matches),
    previousManagerPoints: String(previous.manager.points),
    previousManagerConceded: String(previous.manager.conceded),
    previousFirstThreePoints: String(previous.manager.firstThree.points),
    previousFirstThreeConceded: String(previous.manager.firstThree.conceded),

    previousDroughtDays: String(droughtDaysOf(previous, freezeReference)),
    previousDroughtTag: wonLatest(previous)
      ? "Victory secured"
      : "Clock running",

    // Audited FY2025 balance-sheet figures (Form 20-F), not match facts:
    // they live here so copy files carry no amounts of their own.
    kitPenalty: "£10M",
    broadcastRevenue: "£173.0M",
    europeRevenue: "£31.1M",
    grossBorrowings: "£637M",
    grossBorrowingsDecimal: "£637.0M",
    netDebtAmount: "£551M",
    netDebtDecimal: "£550.9M",
    transferInstallments: "£447M",
    transferInstallmentsDecimal: "£447.1M",
    contingentLiabilities: "£136M",
    contingentDecimal: "£135.8M",
    facilityDrawn: "£265M",
    facilityTotal: "£350M",
    // Scenario totals derived from the five modelled lines (#23), so a
    // template naming them can never drift from the waterfall headline.
    // `scenarioFacts` picks the displayed scenario's total for any copy
    // that quotes it; the static value here is the relegation default.
    relegationTotal,
    mitigationTotal: `£${SCENARIO_TOTALS.mitigation}M`,
    modelledExposureTotal: relegationTotal,
    fy2025Revenue: "£666.5M",
  };
}
