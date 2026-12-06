import { z } from "zod";

export const MANCHESTER_UNITED_TEAM_ID = 12;

const count = z.number().catch(0);
const score = z.number().nullable().catch(null);

export const TeamSchema = z
  .object({
    id: z.number(),
    name: z.string(),
    club: z
      .object({
        name: z.string().optional(),
        abbr: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const StandingsOverallSchema = z
  .object({
    played: count,
    won: count,
    drawn: count,
    lost: count,
    goalsFor: count,
    goalsAgainst: count,
    goalDifference: count,
    points: count,
  })
  .passthrough();

export const StandingsEntrySchema = z
  .object({
    position: count,
    team: TeamSchema,
    overall: StandingsOverallSchema,
  })
  .passthrough();

export const StandingsTableSchema = z
  .object({
    entries: z.array(StandingsEntrySchema).catch([]),
  })
  .passthrough();

export const StandingsResponseSchema = z
  .object({
    tables: z.array(StandingsTableSchema).catch([]),
    compSeason: z
      .object({ label: z.string().optional() })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const FixtureKickoffSchema = z
  .object({
    millis: z.number().catch(0),
    label: z.string().optional(),
    completeness: z.number().catch(0),
  })
  .passthrough()
  .optional();

export const FixtureTeamSchema = z
  .object({
    team: TeamSchema,
    score: score,
  })
  .passthrough();

export const FixtureSchema = z
  .object({
    id: z.number(),
    kickoff: FixtureKickoffSchema,
    teams: z.array(FixtureTeamSchema).catch([]),
    status: z.string().catch("U"),
    outcome: z.string().optional(),
    ground: z
      .object({ name: z.string().optional() })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const MatchResultSchema = z
  .object({
    fixtureId: z.number(),
    kickoffMillis: z.number().catch(0),
    kickoffLabel: z.string().optional(),
    homeTeam: z.string(),
    awayTeam: z.string(),
    homeScore: score,
    awayScore: score,
    outcome: z.string().optional(),
    isCompleted: z.boolean().catch(false),
  })
  .passthrough();

export const FixturesResponseSchema = z
  .object({
    content: z.array(FixtureSchema).catch([]),
    pageInfo: z
      .object({ numEntries: z.number().optional() })
      .passthrough()
      .optional(),
  })
  .passthrough();

export type Team = z.infer<typeof TeamSchema>;
export type StandingsOverall = z.infer<typeof StandingsOverallSchema>;
export type StandingsEntry = z.infer<typeof StandingsEntrySchema>;
export type StandingsTable = z.infer<typeof StandingsTableSchema>;
export type StandingsResponse = z.infer<typeof StandingsResponseSchema>;
export type FixtureKickoff = z.infer<typeof FixtureKickoffSchema>;
export type FixtureTeam = z.infer<typeof FixtureTeamSchema>;
export type Fixture = z.infer<typeof FixtureSchema>;
export type MatchResult = z.infer<typeof MatchResultSchema>;
export type FixturesResponse = z.infer<typeof FixturesResponseSchema>;

export function toMatchResult(fixture: Fixture): MatchResult | null {
  const [home, away] = fixture.teams;

  if (!home || !away) {
    return null;
  }

  const parsed = MatchResultSchema.safeParse({
    fixtureId: fixture.id,
    kickoffMillis: fixture.kickoff?.millis ?? 0,
    kickoffLabel: fixture.kickoff?.label,
    homeTeam: home.team.name,
    awayTeam: away.team.name,
    homeScore: home.score,
    awayScore: away.score,
    outcome: fixture.outcome,
    isCompleted: fixture.status === "C" || fixture.kickoff?.completeness === 3,
  });

  return parsed.success ? parsed.data : null;
}

export function deriveMatchResults(response: FixturesResponse): MatchResult[] {
  return response.content
    .map(toMatchResult)
    .filter((result): result is MatchResult => result !== null);
}
