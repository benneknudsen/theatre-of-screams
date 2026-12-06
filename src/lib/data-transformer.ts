import type { MatchResult, StandingsResponse } from "@/lib/types/premier-league";
import type {
  MatchWin,
  SnapshotData,
  SnapshotMode,
} from "@/types/snapshot";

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

const IPSWICH_WIN: MatchWin = {
  date: "2026-08-30",
  opponent: "Ipswich Town",
  score: "5–2",
  margin: 3,
  venue: "Portman Road",
};

const COVENTRY_WIN: MatchWin = {
  date: "2026-12-05",
  opponent: "Coventry City",
  score: "3–1",
  margin: 2,
  venue: "Old Trafford",
};

const PRE_MATCH_BASELINE: SnapshotBaseline = {
  mode: "pre_match",
  position: 19,
  played: 13,
  points: 8,
  wins: 1,
  draws: 5,
  losses: 7,
  goalsFor: 15,
  goalsAgainst: 29,
  lastWin: IPSWICH_WIN,
  referenceDate: "2026-12-05",
  lastResult: "Newcastle United 2–1 Manchester United",
};

const POST_COVENTRY_BASELINE: SnapshotBaseline = {
  mode: "post_coventry",
  position: 17,
  played: 14,
  points: 11,
  wins: 2,
  draws: 5,
  losses: 7,
  goalsFor: 18,
  goalsAgainst: 30,
  lastWin: COVENTRY_WIN,
  referenceDate: "2026-12-05",
  lastResult: "Manchester United 3–1 Coventry City",
};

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
    lastWin: COVENTRY_WIN,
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
