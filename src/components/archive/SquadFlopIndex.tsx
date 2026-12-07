"use client";

import {
  flopRanking,
  formatContributions,
  formatMinutes,
  squad,
  type SquadPlayer,
} from "@/lib/squad";

/**
 * The squad flop index. Every figure on these cards is read from
 * `src/data/squad.json`, which `npm run simulate` generates from the Premier
 * League player-stats endpoints (`footballapi.pulselive.com`) for compSeason
 * 841, team 12. The ranking is derived at render time by `flopRanking`, so a
 * refreshed squad file changes the cards without anyone editing this file.
 */
const COLUMNS = [
  "Player",
  "Position",
  "Apps",
  "Minutes",
  "Goals · Assists",
  "Cards",
  "Discipline",
];

/** "2 red cards · 3 errors leading to a goal · 1 big chance missed". */
function disciplineSummary(player: SquadPlayer): string {
  const parts: string[] = [];

  if (player.redCards > 0) {
    parts.push(
      `${player.redCards} red card${player.redCards === 1 ? "" : "s"}`,
    );
  }
  if (player.errorsLeadingToGoal > 0) {
    parts.push(
      `${player.errorsLeadingToGoal} error${
        player.errorsLeadingToGoal === 1 ? "" : "s"
      } leading to a goal`,
    );
  }
  if (player.bigChancesMissed > 0) {
    parts.push(
      `${player.bigChancesMissed} big chance${
        player.bigChancesMissed === 1 ? "" : "s"
      } missed`,
    );
  }

  return parts.length > 0 ? parts.join(" · ") : "No dismissals or errors";
}

function shirtLabel(shirt: number): string {
  return shirt > 0 ? String(shirt).padStart(2, "0") : "–";
}

export function SquadFlopIndex() {
  const flops = flopRanking(squad.players).slice(0, 6);

  return (
    <div className="squad-register">
      <div className="squad-columns" aria-hidden="true">
        {COLUMNS.map((column) => (
          <span key={column}>{column}</span>
        ))}
      </div>

      {flops.map((player, index) => (
        <div
          key={player.id}
          className={`squad-row${index < 4 ? " critical-flop" : ""}`}
        >
          <div className="player-cell">
            <span className="player-badge">{shirtLabel(player.shirt)}</span>
            <div>
              <div className="player-name">{player.name}</div>
              <div className="player-sub">
                {player.nation} · {player.ageYears} yrs
              </div>
            </div>
          </div>

          <div className="min-w-0">
            <span className="cell-label">Position</span>
            <span className="pill-tag">{player.position}</span>
          </div>

          <div>
            <span className="cell-label">Apps</span>
            <span className="mono">{player.appearances}</span>
          </div>

          <div>
            <span className="cell-label">Minutes</span>
            <span className="mono">{formatMinutes(player.minutes)}</span>
          </div>

          <div>
            <span className="cell-label">Goals · Assists</span>
            <span className="mono">{formatContributions(player)}</span>
          </div>

          <div>
            <span className="cell-label">Cards</span>
            <span className="mono">
              {player.yellowCards} Y · {player.redCards} R
            </span>
          </div>

          <div className="min-w-0">
            <span className="cell-label">Discipline</span>
            <span className="player-sub text-alarm">
              {disciplineSummary(player)}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
