import {
  ordinal,
  type FormEntry,
  type FormMatch,
  type Status,
} from "./status.ts";
import type { SnapshotMode } from "../types/snapshot.ts";

/**
 * Editorial downside case, not a feed fact. The exposure is modelled from the
 * club's audited FY2025 accounts, so it belongs in code rather than the
 * generated status file.
 */
export const MODELLED_EXPOSURE: Record<SnapshotMode, string> = {
  post_coventry: "£210M",
  pre_match: "£350M",
};

export type StatRow = [string, string];

/** "2 W · 5 D · 7 L" from one snapshot's record. */
export function seasonRecord(entry: FormEntry): string {
  return `${entry.won} W · ${entry.drawn} D · ${entry.lost} L`;
}

/** The feed stores "3-1"; the page renders an en-dash. */
export function lastResultValue(score: string): string {
  return score.replace("-", "–");
}

export function lastResultLabel(
  match: Pick<FormMatch, "atHome" | "opponent">,
): string {
  return match.atHome
    ? "Last result, at Old Trafford"
    : `Last result, away at ${match.opponent}`;
}

/** "Ipswich Town" → "Ipswich", matching the prose's city-name style. */
export function shortClubName(club: string): string {
  return club.replace(/\s+(Town|City)$/u, "");
}

const SHORT_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export function lastWinLabel(lastWin: FormEntry["lastWin"]): string {
  if (!lastWin) return "Last three points: none yet";

  const venue = lastWin.atHome ? "at home to" : "away at";
  const date =
    lastWin.kickoff === null
      ? ""
      : `${SHORT_DATE.format(new Date(lastWin.kickoff))}, `;

  return `Last three points: ${date}${venue} ${shortClubName(lastWin.opponent)}`;
}

function pointGapLabel(gap: number): string {
  if (gap === 0) return "level";
  return gap === 1 ? "one point" : `${gap} points`;
}

export function preMatchStats(
  form: FormEntry,
  relegation: string,
  exposure: string,
): StatRow[] {
  const lastWin = form.lastWin;

  return [
    [String(form.winlessRun), "League games without a win"],
    [
      lastWin ? lastResultValue(lastWin.score) : "—",
      lastWinLabel(lastWin),
    ],
    // Pochettino's first three matches in charge are, on this snapshot, the
    // last three United have played, so concededLastThree is the right field
    // here. concededSeasonFirstThree counts the season's opening three, not his.
    [
      String(form.concededLastThree),
      "Goals conceded in Pochettino's first three matches",
    ],
    [relegation, "Simulated chance of relegation"],
    [seasonRecord(form), `Season record after ${form.played} matches`],
    [exposure, "Modelled exposure"],
  ];
}

export function postMatchStats(
  form: FormEntry,
  relegation: string,
  exposure: string,
): StatRow[] {
  const latest = form.lastFive[0];

  return [
    [
      latest ? lastResultValue(latest.score) : "—",
      latest ? lastResultLabel(latest) : "Last result",
    ],
    [String(form.points), `Points on the board after ${form.played} matches`],
    [
      String(form.concededLastThree),
      "Goals conceded in Pochettino's last three matches",
    ],
    [relegation, "Simulated chance of relegation"],
    [seasonRecord(form), `Season record after ${form.played} matches`],
    [exposure, "Modelled exposure"],
  ];
}

/** The present-day drop-zone sentence, every fact read from the pipeline. */
export function archiveSummary(status: Status): string {
  const lastMatch = status.lastMatch;
  const score = lastMatch?.score ? lastResultValue(lastMatch.score) : "last";
  const opponent = lastMatch
    ? shortClubName(lastMatch.opponent)
    : "the last opponent";

  return `Matchday ${status.gameweek} standings · the bottom six. The ${score} win over ${opponent} leaves United ${ordinal(status.position)} on ${status.points} points, ${pointGapLabel(status.safety.gap)} behind ${ordinal(status.safety.position)}-placed ${shortClubName(status.safety.team)}.`;
}

export function revalidationAnnouncement(status: Status): string {
  const lastMatch = status.lastMatch;
  const score = lastMatch?.score ? lastResultValue(lastMatch.score) : "";
  const opponent = lastMatch?.opponent ?? "";

  return `Present-day snapshot revalidated. Manchester United sit ${ordinal(status.position)} with ${status.points} points after beating ${opponent} ${score}.`;
}
