"use client";

import {
  flopIndexView,
  formatCards,
  formatContributions,
  formatDiscipline,
  formatMinutes,
  squad,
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

function shirtLabel(shirt: number): string {
  return shirt > 0 ? String(shirt).padStart(2, "0") : "–";
}

export function SquadFlopIndex() {
  const view = flopIndexView(squad);

  if (view.status === "unavailable") {
    return (
      <div className="squad-register">
        <div className="bento-card p-5 sm:p-6">
          <p className="type-mono text-ink-secondary">{view.message}</p>
        </div>
      </div>
    );
  }

  const flops = view.flops.slice(0, 6);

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
              {formatCards(player, squad.entities)}
            </span>
          </div>

          <div className="min-w-0">
            <span className="cell-label">Discipline</span>
            <span className="player-sub text-alarm">
              {formatDiscipline(player, squad.entities)}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
