"use client";

import copy from "../../../docs/design/copy.en.json";
import { useSnapshot } from "@/context/SnapshotContext";
import { copyFacts, fillTemplate } from "@/lib/copy-facts";
import { history } from "@/lib/history";
import { rescuePath } from "@/lib/season-facts";
import { simulation } from "@/lib/simulation";
import { status } from "@/lib/status";

/**
 * The advisory road to survival in section 05. It always reads the selected
 * snapshot (current or previous) and shows an explicit missing-forecast
 * message rather than guessing when that snapshot has no rescue target.
 * It never touches the relegation probability or the fixed-point model.
 */
export function SurvivalPath() {
  const { isPresentDay } = useSnapshot();
  const mode = isPresentDay ? "current" : "previous";
  const entry = isPresentDay ? status.form.current : status.form.previous;
  const selectedHistory = isPresentDay ? history : history.previous;
  const snapshot = isPresentDay
    ? simulation.snapshots.current
    : simulation.snapshots.previous;
  const facts = copyFacts(
    status,
    simulation,
    "en-GB",
    undefined,
    selectedHistory ?? null,
    mode,
  );
  const path = rescuePath({
    target: snapshot?.rescueTarget?.points,
    points: entry.points,
    played: entry.played,
  });

  const message = !path.hasForecast
    ? fillTemplate(copy.screams.rescueMissing, facts)
    : path.targetReached
      ? path.currentPpg !== null
        ? fillTemplate(copy.screams.rescueReached, facts)
        : fillTemplate(copy.screams.rescueReachedNoRate, facts)
      : path.impossible
        ? fillTemplate(copy.screams.rescueImpossible, facts)
        : path.currentPpg !== null
          ? fillTemplate(copy.screams.rescueReady, facts)
          : fillTemplate(copy.screams.rescueReadyNoRate, facts);
  const method = path.hasForecast
    ? fillTemplate(copy.screams.rescueMethod, facts)
    : null;
  const rescueTarget =
    path.hasForecast && facts.rescueTarget
      ? `${facts.rescueTarget} pts`
      : "—";
  const pointsNeeded = facts.rescuePointsNeeded || "—";
  const requiredPpg =
    facts.rescueRequiredPpg || (path.requiredPpg?.toFixed(2) ?? "—");
  const currentPpg =
    facts.rescueCurrentPpg || (path.currentPpg?.toFixed(2) ?? "—");
  const probabilityValue = isPresentDay
    ? facts.probability
    : facts.previousProbability;
  const probability = probabilityValue ? `${probabilityValue}%` : "—";

  return (
    <>
      <dl
        aria-label="Survival numbers for this snapshot"
        className="grid grid-cols-2 gap-3 sm:grid-cols-4"
      >
        <div className="bento-card p-4 sm:p-5">
          <dt className="type-eyebrow">Rescue target</dt>
          <dd className="type-stat mt-1 text-2xl tabular-nums text-ink">
            {rescueTarget}
          </dd>
        </div>
        <div className="bento-card p-4 sm:p-5">
          <dt className="type-eyebrow">Points needed</dt>
          <dd className="type-stat mt-1 text-2xl tabular-nums text-ink">
            {pointsNeeded}
          </dd>
        </div>
        <div className="bento-card p-4 sm:p-5">
          <dt className="type-eyebrow">Required / current PPG</dt>
          <dd className="type-stat mt-1 text-2xl tabular-nums text-ink">
            {requiredPpg} / {currentPpg}
          </dd>
        </div>
        <div className="bento-card p-4 sm:p-5">
          <dt className="type-eyebrow">Relegation probability</dt>
          <dd className="type-stat mt-1 text-2xl tabular-nums text-alarm">
            {probability}
          </dd>
        </div>
      </dl>
      <article className="bento-card mt-10 border-l-2 border-l-gold p-5 sm:p-6">
        <p className="type-eyebrow text-gold">{copy.screams.rescueEyebrow}</p>
        <h3 className="type-display mt-2 text-2xl text-ink sm:text-3xl">
          {copy.screams.rescueTitle}
        </h3>
        <p className="mt-4 max-w-[68ch] text-base leading-relaxed text-ink sm:text-lg">
          {message}
        </p>
        {method ? (
          <p className="mt-3 max-w-[68ch] text-sm leading-relaxed text-ink-secondary">
            {method}
          </p>
        ) : null}
      </article>
    </>
  );
}
