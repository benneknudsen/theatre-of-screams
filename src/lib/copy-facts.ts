import christmas from "./christmas.json" with { type: "json" };
import {
  bottomPhrase,
  safetyPhrase as safetyStandingPhrase,
} from "./league-table.ts";
import {
  fixtureCountLabel,
  previousNextMatch,
  reliefLabelFor,
  rescuePath,
  type RescuePath,
} from "./season-facts.ts";
import {
  SCENARIO_TOTALS,
  type AbyssScenario,
} from "./principal-losses.ts";
import { chances, type ChancesData } from "./chances.ts";
import {
  history as committedHistory,
  historyFacts,
  type HistoryData,
} from "./history.ts";
import { ordinal, type FormEntry, type Status } from "./status.ts";
import { formatProbabilityValue } from "./probability-format.ts";
import {
  formatPercentagePoints,
  roundDeltaTenths,
} from "./round-decomposition.ts";
import type { Simulation } from "./simulation.ts";
import {
  UNITED_CUMULATIVE_NET_LOSS_MILLIONS,
  UNITED_FY2026_ACTUALS,
  UNITED_FY2027_GUIDANCE,
  UNITED_LOSS_WINDOW_START_YEAR,
  UNITED_LOSS_YEAR_COUNT,
  formatIsoDate,
  formatMillions,
} from "./club-finances.ts";

/**
 * Every placeholder value a copy template may use, derived from the
 * generated status and simulation so a finished match rewrites the prose
 * with it. Unprefixed keys describe the current snapshot;
 * `previous`-prefixed keys describe the snapshot before the latest match,
 * read from that snapshot's own form entry and table. No JSX lives here:
 * components resolve their strings with `fillTemplate`.
 */

const TOTAL_FIXTURES = 38;
const TOTAL_TEAMS = 20;
const RELEGATION_PLACES = 3;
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

function requiredPaceLineFor(rescue: RescuePath): string {
  if (rescue.remainingMatches <= 0) return SEASON_COMPLETE;
  if (
    !rescue.hasForecast ||
    rescue.target === null ||
    rescue.pointsNeeded === null
  ) {
    return "No advisory rescue target forecast for this round — no required pace shown";
  }
  if (rescue.targetReached) {
    return `Advisory rescue target: ${rescue.target} points — met · no more points required from ${fixtureCountLabel(rescue.remainingMatches)}`;
  }
  const required =
    rescue.requiredPpg === null ? "—" : `${rescue.requiredPpg.toFixed(2)} PPG`;
  if (rescue.impossible) {
    return `Advisory rescue target (model-derived, no guarantee): ${rescue.target} points is out of reach · ${rescue.pointsNeeded} needed from ${fixtureCountLabel(rescue.remainingMatches)} at ${required}`;
  }
  return `Advisory rescue target (model-derived, no guarantee): ${rescue.target} points · ${rescue.pointsNeeded} needed · ${required} from ${fixtureCountLabel(rescue.remainingMatches)}`;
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
 * is the selected scenario's own total — the sum of the four lines shown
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
  locale: "da-DK" | "en-GB" = "en-GB",
  chancesData: ChancesData | null = chances,
  historyData: HistoryData | null = committedHistory,
  mode: "current" | "previous" = "current",
): Record<string, string> {
  const current = status.form.current;
  const previous = status.form.previous;
  const selectedForm = mode === "previous" ? previous : current;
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

  const round = simulation.round;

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
  const chancesTotal = chancesData?.total ?? 0;
  const selectedSnapshot =
    mode === "previous"
      ? simulation.snapshots?.previous
      : simulation.snapshots?.current;
  const rescue = rescuePath({
    target: selectedSnapshot?.rescueTarget?.points,
    points: selectedForm.points,
    played: selectedForm.played,
  });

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
    requiredPaceLine: requiredPaceLineFor(rescue),

    // Simulated-season count from the run itself (`model.runs` in
    // simulation.json, written by simulate-season.mjs), formatted for the
    // copy language instead of written down in either copy file.
    referenceDate: new Date(simulation.references.asOf + "T00:00:00Z").toLocaleDateString(locale, {
      day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
    }),
    simulationRuns: simulation.model.runs.toLocaleString(locale),
    probability: formatProbabilityValue(
      simulation.snapshots.current.relegationProbability,
    ),
    previousProbability: formatProbabilityValue(
      simulation.snapshots.previous.relegationProbability,
    ),
    // The big-chances counts for the absurdity-index template
    // (`absurdity.bigChancesMissed`): the total comes from chances.json,
    // the rate divides it by the matches the current snapshot has played.
    // Both stay empty while there is no positive total to state, so a
    // template filled from these facts can never print a zero count.
    bigChancesTotal: chancesTotal > 0 ? String(chancesTotal) : "",
    bigChancesPerMatch:
      chancesTotal > 0 && current.played > 0
        ? (chancesTotal / current.played).toFixed(1)
        : "",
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
    targetPoints:
      rescue.hasForecast && rescue.target !== null ? String(rescue.target) : "",
    christmasCount: String(christmas.lastSeason - christmas.firstSeason + 1),
    christmasDown: String(christmas.lastSeason - christmas.firstSeason + 1 - christmas.survivors.length),
    christmasFirstThree: christmas.survivors.slice(0, -1).join(", "),
    christmasLast: christmas.survivors.at(-1) ?? "",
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
    // Scenario totals derived from the four modelled lines (#23), so a
    // template naming them can never drift from the waterfall headline.
    // `scenarioFacts` picks the displayed scenario's total for any copy
    // that quotes it; the static value here is the relegation default.
    relegationTotal,
    mitigationTotal: `£${SCENARIO_TOTALS.mitigation}M`,
    modelledExposureTotal: relegationTotal,
    fy2025Revenue: "£666.5M",

    // Sourced club-finance baseline (issue #59): derived from club-finances.ts
    // so the audited figures and the editorial card can never drift apart.
    unitedRevenue: formatMillions(UNITED_FY2026_ACTUALS.revenue.millions),
    unitedOperatingProfit: formatMillions(
      UNITED_FY2026_ACTUALS.operatingProfit.millions,
    ),
    unitedNetLoss: formatMillions(
      UNITED_FY2026_ACTUALS.netLoss.thousands / 1_000,
    ),
    unitedCumulativeLoss: formatMillions(
      UNITED_CUMULATIVE_NET_LOSS_MILLIONS,
    ),
    lossYearCount: String(UNITED_LOSS_YEAR_COUNT),
    actualYear: String(UNITED_FY2026_ACTUALS.fiscalYear),
    guidanceYear: String(UNITED_FY2027_GUIDANCE.fiscalYear),
    lossWindowStartYear: String(UNITED_LOSS_WINDOW_START_YEAR),
    guidanceDate: formatIsoDate(UNITED_FY2027_GUIDANCE.date),

    // Company-you-keep history (#37), derived by `historyFacts` from
    // history.json alone: the stage, the window, United's line today and
    // the clubs that shared it in the completed seasons.
    ...(historyData ? historyFacts(historyData) : {}),

    // The advisory rescue target and path (#68), selected from the same
    // snapshot as the page view. Missing forecasts become empty facts, and
    // the component shows its explicit missing-forecast copy instead.
    rescueTarget: rescue.hasForecast ? String(rescue.target) : "",
    rescuePointsNeeded:
      rescue.pointsNeeded !== null ? String(rescue.pointsNeeded) : "",
    rescueRemaining: String(rescue.remainingMatches),
    rescueRequiredPpg:
      rescue.requiredPpg !== null ? rescue.requiredPpg.toFixed(2) : "",
    rescueCurrentPpg:
      rescue.currentPpg !== null ? rescue.currentPpg.toFixed(2) : "",
    rescueMedian: selectedSnapshot?.rescueTarget
      ? String(selectedSnapshot.rescueTarget.median)
      : "",
    rescueRuns: selectedSnapshot?.rescueTarget
      ? String(selectedSnapshot.rescueTarget.runs)
      : "",
    rescueMaxPerMatch: "3",
    rescueRelegationPosition: String(
      TOTAL_TEAMS - RELEGATION_PLACES + 1,
    ),
  };
}
