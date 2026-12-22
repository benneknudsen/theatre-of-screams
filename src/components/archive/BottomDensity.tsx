"use client";

import copy from "../../../docs/design/copy.en.json";
import { useSnapshot } from "@/context/SnapshotContext";
import { copyFacts, fillTemplate } from "@/lib/copy-facts";
import { history, historySnapshotMatches } from "@/lib/history";
import { simulation } from "@/lib/simulation";
import { status } from "@/lib/status";

/**
 * Bottom-density panel beside the drop-zone table (04). It reads only the
 * selected snapshot's history (current or previous), keeps the bottom pack
 * separate from United's own gap to safety, and refuses a record claim when
 * the season coverage has gaps.
 */
export function BottomDensity() {
  const { isPresentDay, data } = useSnapshot();
  const selected = isPresentDay ? history : history.previous;
  const matches = historySnapshotMatches(selected, data);
  const density = selected?.density;
  if (!matches || !density?.current) return null;

  const COPY_FACTS = copyFacts(
    status,
    simulation,
    "en-GB",
    undefined,
    selected ?? null,
  );
  const recordLine = !density.coverageComplete
    ? fillTemplate(copy.history.density.recordIncomplete, COPY_FACTS)
    : density.recordKind === "shared"
      ? fillTemplate(copy.history.density.recordShared, COPY_FACTS)
      : density.recordKind === "new"
        ? fillTemplate(copy.history.density.recordNew, COPY_FACTS)
        : fillTemplate(copy.history.density.recordNone, COPY_FACTS);
  const coverageLine = selected?.coverage?.complete
    ? fillTemplate(copy.history.density.coverageComplete, COPY_FACTS)
    : fillTemplate(copy.history.density.coverageMissing, COPY_FACTS);

  return (
    <article className="bento-card mt-4 p-5 sm:p-6">
      <p className="type-eyebrow text-gold">
        {copy.history.density.eyebrow}
      </p>
      <div className="mt-3 max-w-[74ch] space-y-2 text-sm leading-relaxed text-ink-secondary sm:text-base">
        <p>{fillTemplate(copy.history.density.gapLine, COPY_FACTS)}</p>
        <p>{fillTemplate(copy.history.density.clubsLine, COPY_FACTS)}</p>
        {density.matchingCount === 1 ? (
          <p>{fillTemplate(copy.history.density.sharedLineOne, COPY_FACTS)}</p>
        ) : density.matchingCount > 0 ? (
          <p>{fillTemplate(copy.history.density.sharedLine, COPY_FACTS)}</p>
        ) : null}
        <p className="text-ink">{recordLine}</p>
        <p className="type-mono text-[10px] text-ink-tertiary">
          {coverageLine}
        </p>
      </div>
      <div className="mt-4 border-t border-hairline pt-4">
        <p className="max-w-[74ch] text-sm leading-relaxed text-ink sm:text-base">
          {fillTemplate(copy.history.density.unitedLine, COPY_FACTS)}
        </p>
      </div>
      <p className="mt-3 max-w-[74ch] type-mono text-[10px] leading-relaxed text-ink-tertiary">
        {fillTemplate(copy.history.density.source, COPY_FACTS)}
      </p>
    </article>
  );
}
