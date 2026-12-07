import type { MatchResult, StandingsResponse } from "@/lib/types/premier-league";
import type {
  MatchWin,
  SnapshotData,
  SnapshotMode,
} from "@/types/snapshot";
import { status, type FormEntry } from "./status.ts";

export const SURVIVAL_TARGET = 40;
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
    referenceDate: REFERENCE_DATE,
    lastResult: lastResultLine(entry),
  };
}

const PRE_MATCH_BASELINE = baselineFrom(status.form.previous, "pre_match");

const POST_COVENTRY_BASELINE = baselineFrom(
  status.form.current,
  "post_coventry",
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
): SnapshotData {
  const remainingFixtures = TOTAL_FIXTURES - baseline.played;
  const pointsNeeded = Math.max(0, SURVIVAL_TARGET - baseline.points);
  const currentPpg = roundToTwo(baseline.points / baseline.played);
  const requiredPpg = roundToTwo(pointsNeeded / remainingFixtures);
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
    survivalTarget: SURVIVAL_TARGET,
    remainingFixtures,
    pointsNeeded,
    currentPpg,
    requiredPpg,
    ppgGap: roundToTwo(requiredPpg - currentPpg),
    daysSinceLastWin,
    droughtBroken: baseline.lastWin !== null && daysSinceLastWin === 0,
    lastWinMargin: baseline.lastWin?.margin ?? 0,
    lastWin: baseline.lastWin,
    referenceDate: baseline.referenceDate,
    lastResult: baseline.lastResult,
  };
}

export function buildSnapshotData(): Record<SnapshotMode, SnapshotData> {
  return {
    pre_match: computeSnapshotData(PRE_MATCH_BASELINE, "snapshot"),
    post_coventry: computeSnapshotData(POST_COVENTRY_BASELINE, "snapshot"),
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

  if (!latest || latest.homeScore === null || latest.awayScore === null) {
    return POST_COVENTRY_BASELINE.lastResult;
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
    mode: "post_coventry",
    position: entry?.position ?? POST_COVENTRY_BASELINE.position,
    played: overall?.played ?? POST_COVENTRY_BASELINE.played,
    points: overall?.points ?? POST_COVENTRY_BASELINE.points,
    wins: overall?.won ?? POST_COVENTRY_BASELINE.wins,
    draws: overall?.drawn ?? POST_COVENTRY_BASELINE.draws,
    losses: overall?.lost ?? POST_COVENTRY_BASELINE.losses,
    goalsFor: overall?.goalsFor ?? POST_COVENTRY_BASELINE.goalsFor,
    goalsAgainst: overall?.goalsAgainst ?? POST_COVENTRY_BASELINE.goalsAgainst,
    lastWin: matchWinFrom(status.form.current.lastWin),
    referenceDate: POST_COVENTRY_BASELINE.referenceDate,
    lastResult: lastResultLabel(results),
  };
}

export function transformSnapshotData(
  input: SnapshotTransformInput = {},
  source: "live" | "snapshot" = "snapshot",
): Record<SnapshotMode, SnapshotData> {
  const postBaseline = input.standings
    ? baselineFromStandings(input.standings, input.results)
    : POST_COVENTRY_BASELINE;

  return {
    pre_match: computeSnapshotData(PRE_MATCH_BASELINE, "snapshot"),
    post_coventry: computeSnapshotData(postBaseline, source),
  };
}
