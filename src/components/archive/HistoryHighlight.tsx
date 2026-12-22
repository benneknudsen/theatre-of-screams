"use client";

import copy from "../../../docs/design/copy.en.json";
import { useSnapshot } from "@/context/SnapshotContext";
import { copyFacts, fillTemplate } from "@/lib/copy-facts";
import { splitFactNumbers } from "@/lib/fact-tokens";
import { history, historyHighlight } from "@/lib/history";
import { simulation } from "@/lib/simulation";
import { status } from "@/lib/status";

function FactText({ text }: { text: string }) {
  return (
    <>
      {splitFactNumbers(text).map((token, index) =>
        token.numeric ? (
          <span
            key={`${index}-${token.text}`}
            className="font-semibold tabular-nums text-ink"
          >
            {token.text}
          </span>
        ) : (
          token.text
        ),
      )}
    </>
  );
}

/**
 * One short observed historical point directly below the barometer. It
 * reads the history that matches the selected snapshot and disappears
 * when that history belongs to another round or has zero comparable
 * clubs; no carousel and no click required to read it.
 */
export function HistoryHighlight() {
  const { isPresentDay, data } = useSnapshot();
  const selected = isPresentDay ? history : history.previous;
  const highlight = historyHighlight(selected, data);
  if (!selected || !highlight) return null;

  const facts: Record<string, string> = {
    ...copyFacts(status, simulation, "en-GB", undefined, selected),
    historyClubsAtOrBelow: String(highlight.clubsAtOrBelow),
    historyRelegated: String(highlight.relegated),
    historySurvived: String(highlight.survived),
  };
  const comparison = fillTemplate(copy.history.highlight.comparison, facts);
  const bestSurvivorLine = highlight.bestSurvivor
    ? fillTemplate(copy.history.highlight.bestSurvivor, facts)
    : null;

  return (
    <div className="border-t border-hairline py-8 sm:py-10">
      <section
        aria-labelledby="history-highlight-title"
        className="bento-card border-l-2 border-l-gold p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 id="history-highlight-title" className="type-eyebrow text-gold">
              {copy.history.highlight.eyebrow}
            </h2>
            <p className="mt-3 max-w-[68ch] text-sm leading-relaxed text-ink sm:text-base">
              <FactText text={comparison} />
            </p>
            {bestSurvivorLine ? (
              <p className="mt-2 max-w-[68ch] text-sm leading-relaxed text-ink-secondary sm:text-base">
                <FactText text={bestSurvivorLine} />
              </p>
            ) : null}
            <p className="mt-3 type-mono text-[10px] text-ink-tertiary">
              {copy.history.highlight.note}
            </p>
          </div>
          <a
            href="#company-you-keep"
            className="inline-flex min-h-11 shrink-0 items-center self-start rounded-full border border-hairline px-4 text-center text-[11px] font-bold text-ink transition-colors duration-[var(--duration-fast)] hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus)] type-mono"
          >
            {copy.history.highlight.link}
          </a>
        </div>
      </section>
    </div>
  );
}
