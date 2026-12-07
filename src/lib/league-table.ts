import type { SnapshotMode } from "../types/snapshot.ts";
import type { Status, StatusTable, StatusTableRow } from "./status.ts";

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

const TABLE_KEY: Record<SnapshotMode, keyof StatusTable> = {
  pre_match: "previous",
  post_coventry: "current",
};

/** The feed stores −12; the page renders it with a true minus sign. */
export function formatGoalDifference(value: number): string {
  return value < 0 ? `${MINUS}${Math.abs(value)}` : String(value);
}

/** "level" / "one point" / "4 points" for the gap to safety. */
export function pointGapLabel(gap: number): string {
  if (gap === 0) return "level";
  return gap === 1 ? "one point" : `${gap} points`;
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
    return "Above the line · level on goal difference";
  }

  const safe = lastSafeClub(table);
  if (united.position <= 16) {
    const gap = safe ? united.points - safe.points : 0;
    return gap === 0
      ? "Above the line · level on points"
      : `Above the line · ${pointGapLabel(gap)} clear`;
  }

  const gap = safe ? Math.max(0, safe.points - united.points) : 0;
  return `Relegation zone · ${pointGapLabel(gap)} from safety`;
}

export function dropZoneCaption(played: number): string {
  return `Matchday ${played} standings · the bottom six`;
}

/** The row the relegation line is drawn after: the last club above it. */
function lastSafeRow(table: StatusTableRow[]): StatusTableRow {
  return table[table.length - RELEGATION_PLACES - 1];
}

/** United's gap to the last safe club in the table for this snapshot. */
export function safetyGap(status: Status, mode: SnapshotMode): number {
  const table = status.table[TABLE_KEY[mode]];
  const united = table.find((row) => row.club === UNITED);
  if (!united) return 0;
  return Math.max(0, lastSafeRow(table).points - united.points);
}

/** The bottom six at one snapshot, straight from the generated table. */
export function dropZoneRows(
  status: Status,
  mode: SnapshotMode,
): LeagueTableRow[] {
  return status.table[TABLE_KEY[mode]].slice(-DROP_ZONE_SIZE).map((row) => {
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
        status.table[TABLE_KEY[mode]],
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
  const table = status.table[TABLE_KEY[mode]];
  return String(table[table.length - RELEGATION_PLACES - 1].position);
}
