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

export const PULSELIVE_BASE_URL = "https://footballapi.pulselive.com/football";
export const PULSELIVE_ORIGIN = "https://www.premierleague.com";
export const DEFAULT_TEAM_ID = MANCHESTER_UNITED_TEAM_ID;
export const REQUEST_TIMEOUT_MS = 2500;

const DEFAULT_COMP_SEASON = 777;

export type DataSource = "live" | "snapshot";
export type SnapshotCopy = (typeof copyEn.snapshots)["post_coventry"];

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

const FALLBACK_STANDINGS: StandingsResponse = {
  tables: [
    {
      entries: [
        {
          position: 17,
          team: unitedTeam,
          overall: {
            played: 14,
            won: 2,
            drawn: 5,
            lost: 7,
            goalsFor: 18,
            goalsAgainst: 30,
            goalDifference: -12,
            points: 11,
          },
        },
      ],
    },
  ],
  compSeason: { label: "2026/27" },
};

const FALLBACK_FIXTURES: FixturesResponse = {
  content: [
    {
      id: 66301,
      kickoff: {
        millis: Date.parse("2026-12-05T15:00:00Z"),
        label: "Victory secured: Manchester United 3–1 Coventry City · Old Trafford",
        completeness: 3,
      },
      teams: [
        { team: unitedTeam, score: 3 },
        { team: { id: 100, name: "Coventry City" }, score: 1 },
      ],
      status: "C",
      outcome: "H",
      ground: { name: copyEn.snapshots.post_coventry.lastVenue },
    },
  ],
  pageInfo: { numEntries: 1 },
};

export function getFallbackSnapshotCopy(
  mode: "pre_match" | "post_coventry",
): SnapshotCopy {
  return mode === "post_coventry"
    ? copyEn.snapshots.post_coventry
    : copyEn.snapshots.pre_match;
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
    copy: getFallbackSnapshotCopy("post_coventry"),
  };
}
