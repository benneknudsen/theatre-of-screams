"use client";

import copy from "../../../docs/design/copy.en.json";
import { copyFacts, fillTemplate } from "@/lib/copy-facts";
import { simulation } from "@/lib/simulation";
import {
  flopIndexView,
  formatCards,
  formatContributions,
  formatMinutes,
  squad,
} from "@/lib/squad";
import { status } from "@/lib/status";

/**
 * The squad flop index for the latest completed match. Every figure comes
 * from the `match` block in `src/data/squad.json`, which `npm run simulate`
 * derives from that fixture's own events; the ranking is computed at render
 * time by `matchFlopRanking`, so a refreshed match changes the card without
 * anyone editing this file. A match that could not be read whole renders
 * the unavailable sentence instead of a list, and a match in which nobody
 * carries positive blame renders its empty sentence; any other match
 * renders up to its six worst positive-blame players. Minutes without a
 * goal contribution count only for attacking roles; cards, own goals and
 * penalties count for every player.
 */
const COLUMNS = ["Player", "Position", "Goals · Assists", "Cards", "Minutes"];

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

  const facts = copyFacts(status, simulation, "en-GB", view.match);
  const heading = fillTemplate(copy.flopIndex.heading, facts);
  const footnote = fillTemplate(copy.flopIndex.footnote, facts);
  // The empty and available branches differ only in the body between them.
  const headingElement = (
    <h3 className="type-display mb-4 text-2xl text-ink sm:text-3xl">
      {heading}
    </h3>
  );
  const footnoteElement = (
    <p className="type-mono mt-4 text-xs text-ink-secondary">{footnote}</p>
  );

  if (view.status === "empty") {
    return (
      <div>
        {headingElement}
        <div className="bento-card p-5 sm:p-6">
          <p className="type-mono text-ink-secondary">
            {fillTemplate(copy.flopIndex.empty, facts)}
          </p>
        </div>
        {footnoteElement}
      </div>
    );
  }

  const flops = view.flops.slice(0, 6);

  return (
    <div>
      {headingElement}
      <div className="squad-register">
        <div className="squad-columns" aria-hidden="true">
          {COLUMNS.map((column) => (
            <span key={column}>{column}</span>
          ))}
        </div>

        {flops.map((player, index) => {
          const squadPlayer = squad.players.find(
            (entry) => entry.id === player.id,
          );

          return (
            <div
              key={player.id}
              className={`squad-row${index < 4 ? " critical-flop" : ""}`}
            >
              <div className="player-cell">
                <span className="player-badge">
                  {shirtLabel(squadPlayer?.shirt ?? 0)}
                </span>
                <div>
                  <div className="player-name">{player.name}</div>
                  {squadPlayer ? (
                    <div className="player-sub">
                      {squadPlayer.nation} · {squadPlayer.ageYears} yrs
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="min-w-0">
                <span className="cell-label">Position</span>
                <span className="pill-tag">
                  {player.positionInfo || squadPlayer?.position || "–"}
                </span>
              </div>

              <div>
                <span className="cell-label">Goals · Assists</span>
                <span className="mono">{formatContributions(player)}</span>
              </div>

              <div>
                <span className="cell-label">Cards</span>
                <span className="mono">{formatCards(player)}</span>
              </div>

              <div>
                <span className="cell-label">Minutes</span>
                <span className="mono">
                  {formatMinutes(player.minutesOnPitch)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      {footnoteElement}
    </div>
  );
}
