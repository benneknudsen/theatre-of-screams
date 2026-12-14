import simulationRaw from "../data/simulation.json" with { type: "json" };
import { safetyPhrase } from "./league-table.ts";
import {
  homeFirstScore,
  previousNextMatch,
  shortClubName,
} from "./season-facts.ts";
import { ordinal, type FormEntry, type Status } from "./status.ts";
import type { SimulationSnapshot } from "./simulation.ts";

const MS_PER_DAY = 86_400_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_MINUTE = 60_000;

const LONG_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function formatLongDate(epochMs: number): string {
  return LONG_DATE.format(new Date(epochMs));
}

type Outcome = "win" | "draw" | "defeat";

function outcomeOf(match: Status["lastMatch"]): Outcome | null {
  if (!match?.score || match.goalsFor === null || match.goalsAgainst === null) {
    return null;
  }
  if (match.goalsFor > match.goalsAgainst) return "win";
  if (match.goalsFor === match.goalsAgainst) return "draw";
  return "defeat";
}

function matchPhrase(status: Status): string | null {
  const match = status.lastMatch;
  const outcome = outcomeOf(match);
  if (!match || !outcome) return null;

  const short = shortClubName(match.opponent);
  if (outcome === "win") {
    return match.atHome ? `win over ${short}` : `win at ${short}`;
  }
  if (outcome === "draw") {
    return `draw with ${short}`;
  }
  return match.atHome ? `defeat to ${short}` : `defeat at ${short}`;
}

/**
 * The hero sentence for the present day: the preposition follows the outcome
 * (`win over`, `draw with`, `defeat at|to`) and the scoreline is home team
 * first, matching the result line for the same match.
 */
/**
 * The baseline hero lead: the count is the matches the baseline snapshot
 * had actually played, which is below its gameweek after a blank round.
 */
export function eraLeadFor(entry: FormEntry): string {
  return `${entry.played} matches have turned an era of restoration into a survival document.`;
}

export function leadFor(status: Status): string {
  const match = status.lastMatch;
  const safetyLabel = safetyGapText(status);

  if (!match?.score || match.goalsFor == null || match.goalsAgainst == null) {
    return `United sit ${ordinal(status.position)} with ${status.points} points after ${status.played} matches.`;
  }

  const outcome = outcomeOf(match) ?? "defeat";
  const preposition =
    outcome === "draw"
      ? "with"
      : !match.atHome
        ? "at"
        : outcome === "win"
          ? "over"
          : "to";

  return `A ${homeFirstScore(match)} ${outcome} ${preposition} ${match.opponent} leaves United on ${status.points} points — ${ordinal(status.position)}, ${safetyLabel}.`;
}

function safetyGapText(status: Status): string {
  const belowRow = status.table.current.find((row) => row.position === 18);
  return safetyPhrase({
    position: status.position,
    points: status.points,
    safetyPosition: status.safety.position,
    safetyTeam: shortClubName(status.safety.team),
    safetyPoints: status.safety.points,
    belowPosition: belowRow?.position,
    belowTeam: belowRow ? shortClubName(belowRow.club) : undefined,
    belowPoints: belowRow?.points,
  });
}

/** Position sentence for one snapshot, read from that snapshot's status. */
export function positionNote(status: Status): string {
  const position = ordinal(status.position);
  const phrase = matchPhrase(status);
  if (!phrase || !status.lastMatch) {
    return `${position} in the table after ${status.played} matches.`;
  }

  return `${position}. The ${homeFirstScore(status.lastMatch)} ${phrase} leaves United ${safetyGapText(status)}.`;
}

/** Points sentence: what the latest match yielded, and the running total. */
export function pointsNote(status: Status): string {
  const outcome = outcomeOf(status.lastMatch);
  const total = `${status.points} points from ${status.played} matches.`;
  if (!status.lastMatch || !outcome) {
    return total;
  }

  const venue = status.lastMatch.atHome
    ? `against ${status.lastMatch.opponent}`
    : `at ${status.lastMatch.opponent}`;

  const gained =
    outcome === "win"
      ? "Three points gained"
      : outcome === "draw"
        ? "One point gained"
        : "No points";
  return `${gained} ${venue} — ${total}`;
}

/** The status as the active snapshot knows it: present day, or the round before. */
export function viewedStatus(status: Status, isPresentDay: boolean): Status {
  if (isPresentDay) return status;

  const previous = status.form.previous;
  const latest = previous.lastFive[0];
  const previousSafetyRow = status.table.previous.find(
    (row) => row.position === status.safety.position,
  );
  const previousSafety = previousSafetyRow
    ? {
        position: previousSafetyRow.position,
        team: previousSafetyRow.club,
        points: previousSafetyRow.points,
        gap: Math.max(0, previousSafetyRow.points - previous.points),
      }
    : status.safety;

  // The baseline clock froze at the kick-off of the fixture after this
  // snapshot's latest played match, derived from that latest match
  // (`previousNextMatch`) — not from the nominal previous gameweek,
  // which at a blank round sits ahead of the match actually played and
  // would freeze the clock at the later current last match instead.
  const following = previousNextMatch(status);
  const freezeKickoff = following?.kickoff ?? status.lastMatch?.kickoff;

  return {
    ...status,
    updatedAt:
      freezeKickoff === null || freezeKickoff === undefined
        ? status.updatedAt
        : new Date(freezeKickoff).toISOString(),
    gameweek: status.previousGameweek,
    played: previous.played,
    position: previous.position,
    points: previous.points,
    pointsFromSafety: previousSafety.gap,
    safety: previousSafety,
    // The viewed snapshot's own table sits in the current slot, so safety
    // derivations (including the club below the line) read one snapshot.
    table: { previous: status.table.previous, current: status.table.previous },
    lastMatch: latest
      ? {
          gameweek: latest.gameweek,
          opponent: latest.opponent,
          atHome: latest.atHome,
          score: latest.score,
          goalsFor: latest.goalsFor,
          goalsAgainst: latest.goalsAgainst,
          kickoff: null,
        }
      : null,
    form: { ...status.form, current: previous },
  };
}

/** Where a projection was cut off, named by its own gameweek. */
export function simulationNote(snapshot: SimulationSnapshot): string {
  return `Mean total across 10,000 simulated seasons from the Matchday ${snapshot.throughGameweek} table.`;
}

/** When the published comparisons appeared, read from the simulation file. */
export function simulationCitation(status: Status): string {
  const references = (
    simulationRaw as { references: { asOf: string } }
  ).references;
  const asOf = references.asOf || status.updatedAt.slice(0, 10);
  const published = formatLongDate(Date.parse(`${asOf}T00:00:00Z`));

  return `Published on ${published}. Neither source has published a post-match figure.`;
}

export function wonLatestMatch(status: Status): boolean {
  const lastWin = status.form.current.lastWin;
  return Boolean(
    lastWin && status.lastMatch && lastWin.gameweek === status.lastMatch.gameweek,
  );
}

export interface ClockParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

/**
 * The one clock arithmetic: split the span from `kickoff` to `now` into
 * days/hours/minutes/seconds. A missing kick-off, or `now` before it,
 * reads as all zeros.
 */
export function clockParts(
  kickoff: number | null | undefined,
  now: number,
): ClockParts {
  const elapsed = kickoff == null ? 0 : Math.max(0, now - kickoff);

  return {
    days: Math.floor(elapsed / MS_PER_DAY),
    hours: Math.floor(elapsed / MS_PER_HOUR) % 24,
    minutes: Math.floor(elapsed / MS_PER_MINUTE) % 60,
    seconds: Math.floor(elapsed / 1_000) % 60,
  };
}

/**
 * Whole days between the last win's kick-off and `now` — or the status
 * timestamp when `now` is omitted (the pre-#40 default).
 */
export function clockDays(status: Status, now?: number): number {
  const kickoff = status.form.current.lastWin?.kickoff;
  return clockParts(kickoff, now ?? Date.parse(status.updatedAt)).days;
}

export function clockEyebrow(status: Status): string {
  return wonLatestMatch(status)
    ? "Status · Victory secured"
    : "Status · Clock running";
}

/** "Manchester United 3–1 Coventry City" / "Crystal Palace 2–1 Manchester United". */
function lastWinLine(status: Status): string | null {
  const lastWin = status.form.current.lastWin;
  if (!lastWin) return null;

  const [goalsFor, goalsAgainst] = lastWin.score.split("-").map(Number);
  const score = homeFirstScore({
    atHome: lastWin.atHome,
    goalsFor,
    goalsAgainst,
  });
  const line = lastWin.atHome
    ? `Manchester United ${score} ${lastWin.opponent}`
    : `${lastWin.opponent} ${score} Manchester United`;
  const venue = lastWin.atHome ? "Old Trafford" : "away";
  const date =
    lastWin.kickoff === null ? "" : ` · ${formatLongDate(lastWin.kickoff)}`;

  return `${line} · ${venue}${date}`;
}

export function clockBody(status: Status, now?: number): string {
  const win = lastWinLine(status);
  if (!win) {
    return "No league win yet this season.";
  }
  if (wonLatestMatch(status)) {
    return `Victory secured: ${win}.`;
  }

  const days = clockDays(status, now);
  return `${days} ${days === 1 ? "day" : "days"} since the last league win: ${win}.`;
}
