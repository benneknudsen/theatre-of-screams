import type { SnapshotMode } from "../types/snapshot.ts";
import { ordinal, type Status, type StatusTableRow } from "./status.ts";

/** One rendered row of the drop zone, with the feed's numbers as strings. */
export interface LeagueTableRow {
  pos: string;
  club: string;
  gp: string;
  gd: string;
  pts: string;
  record?: string;
  destination?: string;
}

const MINUS = "−";
const DROP_ZONE_SIZE = 6;
const RELEGATION_PLACES = 3;
const UNITED = "Manchester United";

/** The feed stores −12; the page renders it with a true minus sign. */
export function formatGoalDifference(value: number): string {
  return value < 0 ? `${MINUS}${Math.abs(value)}` : String(value);
}

/** "level" / "one point" / "4 points" for the gap to safety. */
export function pointGapLabel(gap: number): string {
  if (gap === 0) return "level";
  return gap === 1 ? "one point" : `${gap} points`;
}

/** "2 points clear of X" / "2 points behind X" / "level on points with X". */
function gapPhrase(clear: number, place: string): string {
  if (clear > 0) return `${pointGapLabel(clear)} clear of ${place}`;
  if (clear < 0) return `${pointGapLabel(-clear)} behind ${place}`;
  return `level on points with ${place}`;
}

/**
 * The safety sentence for one snapshot, from the points themselves — never
 * from the clamped `safety.gap`, which is 0 both when level and when above
 * the line. Above the line reads "clear", behind it reads "behind", and
 * equal points read "level on points", whatever the position.
 */
export function safetyPhrase(input: {
  position: number;
  points: number;
  safetyPosition: number;
  safetyTeam: string;
  safetyPoints: number;
  /** The club one place below the safety club, for when United hold that place. */
  belowPosition?: number;
  belowTeam?: string;
  belowPoints?: number;
}): string {
  // When United themselves are the safety club the sentence is about United,
  // so it must never name United as the club they are measured against: the
  // reference becomes the club below the line, and the line itself is named.
  if (input.safetyTeam === UNITED) {
    if (input.belowTeam === undefined || input.belowPoints === undefined) {
      return "above the line";
    }
    const belowPlace = `${ordinal(input.belowPosition ?? input.safetyPosition + 1)}-placed ${input.belowTeam}`;
    return `above the line · ${gapPhrase(input.points - input.belowPoints, belowPlace)}`;
  }

  const place = `${ordinal(input.safetyPosition)}-placed ${input.safetyTeam}`;

  return gapPhrase(input.points - input.safetyPoints, place);
}

/**
 * The bottom-club sentence for one snapshot, from the points themselves.
 * When United are the bottom club the sentence must never measure United
 * against United: the reference becomes the club one place above, and the
 * gap reads from their points to United's.
 */
export function bottomPhrase(
  table: readonly StatusTableRow[],
  unitedPoints: number,
): string {
  const bottom = table.at(-1);
  if (!bottom) return "";

  if (bottom.club !== UNITED) {
    return `${bottom.club} (${ordinal(bottom.position)}) · ${gapPhrase(bottom.points - unitedPoints, "United")}`;
  }

  const above = table.find((row) => row.position === bottom.position - 1);
  if (!above) return `${bottom.club} (${ordinal(bottom.position)})`;

  const place = `${ordinal(above.position)}-placed ${above.club}`;
  return `${bottom.club} (${ordinal(bottom.position)}) · ${gapPhrase(unitedPoints - above.points, place)}`;
}

export function unitedRecord(row: StatusTableRow): string {
  return `${row.won} W · ${row.drawn} D · ${row.lost} L · ${row.goalsFor} GF · ${row.goalsAgainst} GA`;
}

/** The club one place above the drop zone: 17th in a 20-club table. */
function lastSafeClub(table: StatusTableRow[]): StatusTableRow | undefined {
  return table.find((row) => row.position === 17);
}

export function unitedDestination(
  united: StatusTableRow,
  table: StatusTableRow[],
): string {
  if (united.position === 17) {
    const below = table.find((row) => row.position === 18);
    if (!below) return "Above the line · level on goal difference";

    const place = `${ordinal(below.position)}-placed ${below.club}`;
    const clear = united.points - below.points;
    if (clear !== 0) {
      return `Above the line · ${gapPhrase(clear, place)}`;
    }
    if (united.goalDifference === below.goalDifference) {
      return `Above the line · level on goal difference with ${place}`;
    }
    return `Above the line · level on points with ${place}`;
  }

  const safe = lastSafeClub(table);
  if (united.position <= 16) {
    const gap = safe ? united.points - safe.points : 0;
    return gap === 0
      ? "Above the line · level on points"
      : `Above the line · ${pointGapLabel(gap)} clear`;
  }

  const behind = safe ? safe.points - united.points : 0;
  if (behind <= 0) return "Relegation zone · level on points";
  return `Relegation zone · ${pointGapLabel(behind)} from safety`;
}

/**
 * The matchday label for the drop-zone standings, from the gameweek — the
 * round the standings are labelled with everywhere else (the header, the
 * archive summary). Never from the played count: in a blank round the
 * gameweek has advanced while played has not, and the table and the
 * archive heading must still name the same matchday.
 */
export function dropZoneCaption(gameweek: number): string {
  return `Matchday ${gameweek} standings · the bottom six`;
}

/** The row the relegation line is drawn after: the last club above it. */
function lastSafeRow(table: StatusTableRow[]): StatusTableRow {
  return table[table.length - RELEGATION_PLACES - 1];
}

/** United's gap to the last safe club in the table for this snapshot. */
export function safetyGap(status: Status, mode: SnapshotMode): number {
  const table = status.table[mode];
  const united = table.find((row) => row.club === UNITED);
  if (!united) return 0;
  return Math.max(0, lastSafeRow(table).points - united.points);
}

/** The bottom six at one snapshot, straight from the generated table. */
export function dropZoneRows(
  status: Status,
  mode: SnapshotMode,
): LeagueTableRow[] {
  return status.table[mode].slice(-DROP_ZONE_SIZE).map((row) => {
    const rendered: LeagueTableRow = {
      pos: String(row.position),
      club: row.club,
      gp: String(row.played),
      gd: formatGoalDifference(row.goalDifference),
      pts: String(row.points),
    };

    if (row.club === UNITED) {
      rendered.record = unitedRecord(row);
      rendered.destination = unitedDestination(
        row,
        status.table[mode],
      );
    }

    return rendered;
  });
}

/**
 * The position the relegation line is drawn after: the last club above the
 * bottom three. Derived from the table, so a change in league size moves it.
 */
export function relegationAfterPos(
  status: Status,
  mode: SnapshotMode,
): string {
  const table = status.table[mode];
  return String(lastSafeRow(table).position);
}
