import {
  bottomPhrase,
  safetyPhrase as safetyStandingPhrase,
} from "./league-table.ts";
import {
  fixtureCountLabel,
  previousNextMatch,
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

function requiredPpg(points: number, played: number): number | null {
  const remaining = TOTAL_FIXTURES - played;
  return remaining > 0
    ? Math.max(0, SURVIVAL_TARGET - points) / remaining
    : null;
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

/**
 * The latest-match facts the flop-index copy templates name, taken from the
 * match block `npm run simulate` writes into squad.json (or, when a caller
 * passes none, derived from `status.lastMatch`, which describes the same
 * fixture). `unmatchedEvents` only exists on the match block, so the
 * status-derived form leaves it empty.
 */
export interface MatchCopySource {
  gameweek: number;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  unmatchedEvents: number;
}

function matchCopyFacts(
  status: Status,
  match?: MatchCopySource | null,
): Record<string, string> {
  if (match) {
    return {
      matchGameweek: String(match.gameweek),
      matchHomeTeam: match.homeTeam,
      matchAwayTeam: match.awayTeam,
      matchHomeScore: String(match.homeScore),
      matchAwayScore: String(match.awayScore),
      matchUnmatchedEvents: String(match.unmatchedEvents),
    };
  }

  const last = status.lastMatch;

  if (!last || last.goalsFor === null || last.goalsAgainst === null) {
    return {
      matchGameweek: String(status.gameweek),
      matchHomeTeam: "",
      matchAwayTeam: "",
      matchHomeScore: "",
      matchAwayScore: "",
      matchUnmatchedEvents: "",
    };
  }

  return {
    matchGameweek: String(last.gameweek),
    matchHomeTeam: last.atHome ? "Manchester United" : last.opponent,
    matchAwayTeam: last.atHome ? last.opponent : "Manchester United",
    matchHomeScore: String(last.atHome ? last.goalsFor : last.goalsAgainst),
    matchAwayScore: String(last.atHome ? last.goalsAgainst : last.goalsFor),
    matchUnmatchedEvents: "",
  };
}

export function copyFacts(
  status: Status,
  simulation: Simulation,
  locale: "da-DK" | "en-GB" = "en-GB",
  match?: MatchCopySource | null,
): Record<string, string> {
  const current = status.form.current;
  const previous = status.form.previous;
  const lastMatch = status.lastMatch;
  const nextMatch = status.nextMatch;
  const previousLatest = previous.lastFive[0] ?? null;

  const safetyRow = status.table.previous.find((row) => row.position === 17);
  const previousSafetyTeam = safetyRow?.club ?? status.safety.team;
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

  const requiredPpgValue = requiredPpg(status.points, status.played);
  const round = simulation.round;
  const remainingFixturesValue = Math.max(0, TOTAL_FIXTURES - status.played);

  const previousNext = previousNextMatch(status);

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
    ...matchCopyFacts(status, match),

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

    lastScore: homeFirstScore(lastMatch),
    lastVenue: venueLabel(lastMatch),
    lastTag: outcomeTag(lastOutcome),
    lastResultPhrase: resultPhrase(lastMatch),
    lastResultLine: resultLine(lastMatch),

    nextVenue: venueLabel(nextMatch),
    nextTag: nextKickoff,
    nextResultLine: nextResultLine(nextMatch),

    // Full pace sentences, so the season-complete case can replace the
    // sentence instead of rendering a pace from 0 fixtures (AC54).
    requiredPaceLine:
      remainingFixturesValue > 0 && requiredPpgValue !== null
        ? `Required survival pace: ${requiredPpgValue.toFixed(2)} PPG from ${fixtureCountLabel(remainingFixturesValue)}`
        : SEASON_COMPLETE,

    // Simulated-season count from the run itself (`model.runs` in
    // simulation.json, written by simulate-season.mjs), formatted for the
    // copy language instead of written down in either copy file.
    simulationRuns: simulation.model.runs.toLocaleString(locale),
    probability: formatProbabilityValue(
      simulation.snapshots.current.relegationProbability,
    ),
    previousProbability: formatProbabilityValue(
      simulation.snapshots.previous.relegationProbability,
    ),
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

    reliefLabel: reliefLabelFor(current),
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

    previousPosition: String(previous.position),
    previousOrdinalPosition: ordinal(previous.position),
    previousPoints: String(previous.points),

    previousLastScore: homeFirstScore(previousLatest),
    previousLastVenue: venueLabel(previousLatest),
    previousLastTag:
      previousOutcome === null
        ? "No previous matchday yet"
        : outcomeTag(previousOutcome),
    previousLastResultPhrase: previousLatest
      ? resultPhrase(previousLatest)
      : "No previous matchday yet",
    previousLastResultLine: resultLine(previousLatest),

    previousNextVenue: venueLabel(previousNext),
    previousNextTag: previousNextKickoff,
    previousNextResultLine: nextResultLine(previousNext),

    previousReliefLabel: reliefLabelFor(previous),

    previousBottomPhrase: bottomPhrase(status.table.previous, previous.points),

    previousWinlessRun: String(previous.winlessRun),
    previousLastWinDate: formatLongDate(previous.lastWin?.kickoff ?? null),
    previousLastWinLine: lastWinLineOf(previous),

    previousFirstThreeConceded: String(previous.manager.firstThree.conceded),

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
