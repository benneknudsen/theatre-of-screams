import {
  deriveMatchResults,
  FixturesResponseSchema,
  MANCHESTER_UNITED_TEAM_ID,
  StandingsResponseSchema,
  type FixturesResponse,
  type MatchResult,
  type StandingsResponse,
} from "@/lib/types/premier-league";
import copyEn from "../../../docs/design/copy.en.json";
import { PREMIER_LEAGUE_COMPETITION } from "../../../scripts/lib/competition.mjs";
import { resultLine, status } from "@/lib/status";

export const PULSELIVE_BASE_URL = "https://footballapi.pulselive.com/football";
export const PULSELIVE_ORIGIN = "https://www.premierleague.com";
export const DEFAULT_TEAM_ID = MANCHESTER_UNITED_TEAM_ID;
export const REQUEST_TIMEOUT_MS = 2500;

const DEFAULT_COMP_SEASON = 777;

export type DataSource = "live" | "snapshot";
export type SnapshotCopy =
  | (typeof copyEn.snapshots)["current"]
  | (typeof copyEn.snapshots)["previous"];

export interface ApiResult<T> {
  data: T;
  source: DataSource;
  reason?: string;
}

const PULSELIVE_HEADERS: HeadersInit = {
  Origin: PULSELIVE_ORIGIN,
  "Content-Type": "application/json",
  Accept: "application/json",
  "User-Agent": "theatre-of-screams/1.0 (+https://www.premierleague.com)",
};

const unitedTeam = {
  id: MANCHESTER_UNITED_TEAM_ID,
  name: "Manchester United",
  club: { name: "Manchester United", abbr: "MUN" },
};

// The fallbacks mirror the committed snapshot, so a finished match moves
// them too instead of pinning one fixture's numbers in code.
const FALLBACK_FORM = status.form.current;
const FALLBACK_LAST_MATCH = status.lastMatch;

const FALLBACK_STANDINGS: StandingsResponse = {
  tables: [
    {
      entries: [
        {
          position: FALLBACK_FORM.position,
          team: unitedTeam,
          overall: {
            played: FALLBACK_FORM.played,
            won: FALLBACK_FORM.won,
            drawn: FALLBACK_FORM.drawn,
            lost: FALLBACK_FORM.lost,
            goalsFor: FALLBACK_FORM.goalsFor,
            goalsAgainst: FALLBACK_FORM.goalsAgainst,
            goalDifference: FALLBACK_FORM.goalsFor - FALLBACK_FORM.goalsAgainst,
            points: FALLBACK_FORM.points,
          },
        },
      ],
    },
  ],
  compSeason: { label: "2026/27" },
};

const FALLBACK_FIXTURES: FixturesResponse = ((): FixturesResponse => {
  const match = FALLBACK_LAST_MATCH;
  const goalsFor = match?.goalsFor ?? 0;
  const goalsAgainst = match?.goalsAgainst ?? 0;
  const opponentTeam = { id: 100, name: match?.opponent ?? "" };
  const homeTeam = match?.atHome ? unitedTeam : opponentTeam;
  const awayTeam = match?.atHome ? opponentTeam : unitedTeam;

  return {
    content: [
      {
        id: match?.gameweek ?? 0,
        kickoff: {
          millis: match?.kickoff ?? 0,
          label: resultLine(match) ?? "",
          completeness: 3,
        },
        teams: [
          { team: homeTeam, score: match?.atHome ? goalsFor : goalsAgainst },
          { team: awayTeam, score: match?.atHome ? goalsAgainst : goalsFor },
        ],
        status: "C",
        outcome:
          goalsFor === goalsAgainst ? "D" : goalsFor > goalsAgainst
            ? match?.atHome
              ? "H"
              : "A"
            : match?.atHome
              ? "A"
              : "H",
        ground: { name: match?.atHome ? "Old Trafford" : "" },
      },
    ],
    pageInfo: { numEntries: 1 },
  };
})();

export function getFallbackSnapshotCopy(
  mode: "previous" | "current",
): SnapshotCopy {
  return mode === "current"
    ? copyEn.snapshots.current
    : copyEn.snapshots.previous;
}

async function requestPulseLive(path: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${PULSELIVE_BASE_URL}${path}`, {
      headers: PULSELIVE_HEADERS,
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`PulseLive responded with ${response.status}`);
    }

    return (await response.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchStandings(): Promise<
  ApiResult<StandingsResponse>
> {
  const params = new URLSearchParams({
    comp: String(PREMIER_LEAGUE_COMPETITION),
    compSeasons: String(DEFAULT_COMP_SEASON),
    altIds: "true",
  });

  try {
    const payload = await requestPulseLive(`/standings?${params.toString()}`);
    const parsed = StandingsResponseSchema.safeParse(payload);

    if (!parsed.success) {
      return {
        data: FALLBACK_STANDINGS,
        source: "snapshot",
        reason: "PulseLive standings failed schema validation",
      };
    }

    return { data: parsed.data, source: "live" };
  } catch (error) {
    return {
      data: FALLBACK_STANDINGS,
      source: "snapshot",
      reason: error instanceof Error ? error.message : "PulseLive unreachable",
    };
  }
}

export async function fetchTeamFixtures(
  teamId: number = DEFAULT_TEAM_ID,
): Promise<ApiResult<FixturesResponse>> {
  const params = new URLSearchParams({
    teams: String(teamId),
    comps: String(PREMIER_LEAGUE_COMPETITION),
    compSeasons: String(DEFAULT_COMP_SEASON),
    page: "0",
    pageSize: "30",
    sort: "desc",
    statuses: "C,U,L",
    altIds: "true",
  });

  try {
    const payload = await requestPulseLive(`/fixtures?${params.toString()}`);
    const parsed = FixturesResponseSchema.safeParse(payload);

    if (!parsed.success) {
      return {
        data: FALLBACK_FIXTURES,
        source: "snapshot",
        reason: "PulseLive fixtures failed schema validation",
      };
    }

    return { data: parsed.data, source: "live" };
  } catch (error) {
    return {
      data: FALLBACK_FIXTURES,
      source: "snapshot",
      reason: error instanceof Error ? error.message : "PulseLive unreachable",
    };
  }
}

export interface LiveSnapshotInput {
  standings: StandingsResponse;
  results: MatchResult[];
  source: DataSource;
  copy: SnapshotCopy;
}

export async function getLiveSnapshotInput(): Promise<LiveSnapshotInput> {
  const [standings, fixtures] = await Promise.all([
    fetchStandings(),
    fetchTeamFixtures(),
  ]);

  return {
    standings: standings.data,
    results: deriveMatchResults(fixtures.data),
    source:
      standings.source === "live" && fixtures.source === "live"
        ? "live"
        : "snapshot",
    copy: getFallbackSnapshotCopy("current"),
  };
}
