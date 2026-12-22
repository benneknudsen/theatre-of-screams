import raw from "../data/simulation.json" with { type: "json" };
import type { MatchResult, StandingsResponse } from "@/lib/types/premier-league";
import type {
  MatchWin,
  SnapshotData,
  SnapshotMode,
} from "@/types/snapshot";
import { previousNextMatch, rescuePath } from "./season-facts.ts";
import type { Simulation } from "./simulation.ts";
import { status, type FormEntry } from "./status.ts";

const COMMITTED_SIMULATION = raw as Simulation;
export const TOTAL_FIXTURES = 38;

const MS_PER_DAY = 86_400_000;
const UNITED_TEAM_ID = 12;

interface SnapshotBaseline {
  mode: SnapshotMode;
  position: number;
  played: number;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  lastWin: MatchWin | null;
  referenceDate: string;
  lastResult: string;
}

function isoDate(kickoff: number | null): string {
  return kickoff === null ? "" : new Date(kickoff).toISOString().slice(0, 10);
}

const REFERENCE_DATE =
  isoDate(status.lastMatch?.kickoff ?? null) || status.updatedAt.slice(0, 10);

// The previous snapshot's clock froze at the kick-off of the fixture
// after its latest played match, not at the current last match: at a
// blank round those differ by a round, and the baseline must not run
// long. In a normal sequence the two kick-offs are the same match.
const PREVIOUS_REFERENCE_DATE =
  isoDate(previousNextMatch(status)?.kickoff ?? null) || REFERENCE_DATE;

function matchWinFrom(lastWin: FormEntry["lastWin"]): MatchWin | null {
  if (!lastWin) return null;

  const [goalsFor, goalsAgainst] = lastWin.score.split("-").map(Number);

  return {
    date: isoDate(lastWin.kickoff),
    opponent: lastWin.opponent,
    score: lastWin.score.replace("-", "–"),
    margin: Math.abs(goalsFor - goalsAgainst),
    venue: lastWin.atHome ? "Old Trafford" : "away",
  };
}

function lastResultLine(entry: FormEntry): string {
  const latest = entry.lastFive[0];
  if (!latest) return "";

  // `score` is stored from United's perspective, so the away line has to put
  // the opponent's goals first.
  return latest.atHome
    ? `Manchester United ${latest.score.replace("-", "–")} ${latest.opponent}`
    : `${latest.opponent} ${latest.goalsAgainst}–${latest.goalsFor} Manchester United`;
}

function baselineFrom(entry: FormEntry, mode: SnapshotMode): SnapshotBaseline {
  return {
    mode,
    position: entry.position,
    played: entry.played,
    points: entry.points,
    wins: entry.won,
    draws: entry.drawn,
    losses: entry.lost,
    goalsFor: entry.goalsFor,
    goalsAgainst: entry.goalsAgainst,
    lastWin: matchWinFrom(entry.lastWin),
    referenceDate: mode === "previous" ? PREVIOUS_REFERENCE_DATE : REFERENCE_DATE,
    lastResult: lastResultLine(entry),
  };
}

const PREVIOUS_BASELINE = baselineFrom(status.form.previous, "previous");

const CURRENT_BASELINE = baselineFrom(
  status.form.current,
  "current",
);

function roundToTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function daysBetween(fromISO: string, toISO: string): number {
  const from = Date.parse(`${fromISO}T00:00:00Z`);
  const to = Date.parse(`${toISO}T00:00:00Z`);
  return Math.max(0, Math.round((to - from) / MS_PER_DAY));
}

function computeSnapshotData(
  baseline: SnapshotBaseline,
  source: "live" | "snapshot",
  simulation: Simulation,
): SnapshotData {
  const selectedSnapshot =
    baseline.mode === "previous"
      ? simulation.snapshots.previous
      : simulation.snapshots.current;
  const rescue = rescuePath({
    target: selectedSnapshot?.rescueTarget?.points,
    points: baseline.points,
    played: baseline.played,
    totalMatches: TOTAL_FIXTURES,
  });
  const daysSinceLastWin = baseline.lastWin
    ? daysBetween(baseline.lastWin.date, baseline.referenceDate)
    : 0;

  return {
    mode: baseline.mode,
    source,
    position: baseline.position,
    played: baseline.played,
    points: baseline.points,
    wins: baseline.wins,
    draws: baseline.draws,
    losses: baseline.losses,
    goalsFor: baseline.goalsFor,
    goalsAgainst: baseline.goalsAgainst,
    goalDifference: baseline.goalsFor - baseline.goalsAgainst,
    survivalTarget: rescue.target,
    remainingFixtures: rescue.remainingMatches,
    pointsNeeded: rescue.pointsNeeded,
    currentPpg: rescue.currentPpg,
    requiredPpg: rescue.requiredPpg,
    ppgGap:
      rescue.requiredPpg !== null && rescue.currentPpg !== null
        ? roundToTwo(rescue.requiredPpg - rescue.currentPpg)
        : null,
    daysSinceLastWin,
    droughtBroken: baseline.lastWin !== null && daysSinceLastWin === 0,
    lastWinMargin: baseline.lastWin?.margin ?? 0,
    lastWin: baseline.lastWin,
    referenceDate: baseline.referenceDate,
    lastResult: baseline.lastResult,
  };
}

export function buildSnapshotData(
  simulation: Simulation = COMMITTED_SIMULATION,
): Record<SnapshotMode, SnapshotData> {
  return {
    previous: computeSnapshotData(PREVIOUS_BASELINE, "snapshot", simulation),
    current: computeSnapshotData(CURRENT_BASELINE, "snapshot", simulation),
  };
}

export interface SnapshotTransformInput {
  standings?: StandingsResponse;
  results?: MatchResult[];
}

function lastResultLabel(results?: MatchResult[]): string {
  const latest = (results ?? [])
    .filter(
      (result) =>
        result.isCompleted &&
        result.homeScore !== null &&
        result.awayScore !== null,
    )
    .sort((a, b) => b.kickoffMillis - a.kickoffMillis)[0];

  if (!latest) {
    return CURRENT_BASELINE.lastResult;
  }

  return `${latest.homeTeam} ${latest.homeScore}–${latest.awayScore} ${latest.awayTeam}`;
}

function baselineFromStandings(
  standings: StandingsResponse,
  results?: MatchResult[],
): SnapshotBaseline {
  const entry = standings.tables
    .flatMap((table) => table.entries)
    .find(
      (candidate) =>
        candidate.team.id === UNITED_TEAM_ID ||
        candidate.team.name.includes("Manchester United"),
    );
  const overall = entry?.overall;

  return {
    mode: "current",
    position: entry?.position ?? CURRENT_BASELINE.position,
    played: overall?.played ?? CURRENT_BASELINE.played,
    points: overall?.points ?? CURRENT_BASELINE.points,
    wins: overall?.won ?? CURRENT_BASELINE.wins,
    draws: overall?.drawn ?? CURRENT_BASELINE.draws,
    losses: overall?.lost ?? CURRENT_BASELINE.losses,
    goalsFor: overall?.goalsFor ?? CURRENT_BASELINE.goalsFor,
    goalsAgainst: overall?.goalsAgainst ?? CURRENT_BASELINE.goalsAgainst,
    lastWin: matchWinFrom(status.form.current.lastWin),
    referenceDate: CURRENT_BASELINE.referenceDate,
    lastResult: lastResultLabel(results),
  };
}

export function transformSnapshotData(
  input: SnapshotTransformInput = {},
  source: "live" | "snapshot" = "snapshot",
  simulation: Simulation = COMMITTED_SIMULATION,
): Record<SnapshotMode, SnapshotData> {
  const currentBaseline = input.standings
    ? baselineFromStandings(input.standings, input.results)
    : CURRENT_BASELINE;

  return {
    previous: computeSnapshotData(PREVIOUS_BASELINE, "snapshot", simulation),
    current: computeSnapshotData(currentBaseline, source, simulation),
  };
}
