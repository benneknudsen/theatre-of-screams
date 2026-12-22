"use client";

import copy from "../../../docs/design/copy.en.json";
import { useSnapshot } from "@/context/SnapshotContext";
import { copyFacts, fillTemplate } from "@/lib/copy-facts";
import { splitFactNumbers } from "@/lib/fact-tokens";
import {
  history,
  historyHighlight,
  historyRelegationRate,
} from "@/lib/history";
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
 * The observed historical point directly below the barometer: the
 * relegation rate of comparable clubs as a gold key figure, clearly
 * labelled as history rather than the model forecast. It reads the
 * history that matches the selected snapshot and disappears when that
 * history belongs to another round or has zero comparable clubs; no
 * carousel and no click required to read it.
 */
export function HistoryHighlight() {
  const { isPresentDay, data } = useSnapshot();
  const selected = isPresentDay ? history : history.previous;
  const highlight = historyHighlight(selected, data);
  if (!selected || !highlight) return null;

  const rate = historyRelegationRate(highlight);
  const facts: Record<string, string> = {
    ...copyFacts(status, simulation, "en-GB", undefined, selected),
    historyClubsAtOrBelow: String(highlight.clubsAtOrBelow),
    historyRelegated: String(highlight.relegated),
    historySurvived: String(highlight.survived),
  };
  const comparison = fillTemplate(copy.history.highlight.comparison, facts);
  const rateLabel = fillTemplate(copy.history.highlight.rateLabel, facts);
  const rateScope = fillTemplate(copy.history.highlight.rateScope, facts);
  const bestSurvivorLine = highlight.bestSurvivor
    ? fillTemplate(copy.history.highlight.bestSurvivor, facts)
    : null;

  return (
    <div className="border-t border-hairline py-8 sm:py-10">
      <section
        aria-labelledby="history-highlight-title"
        className="bento-card border-l-2 border-l-gold px-5 py-4 sm:p-6"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 id="history-highlight-title" className="type-eyebrow text-gold">
                {copy.history.highlight.books}
              </h2>
              <p className="sr-only">
                {copy.history.highlight.eyebrow}
              </p>
              <p className="text-xs font-semibold leading-snug text-ink-secondary">
                {copy.history.highlight.rateNote}
              </p>
            </div>
            <div className="mt-1.5 grid gap-1.5 sm:grid-cols-[minmax(0,240px)_minmax(0,1fr)] sm:gap-6">
              {rate !== null ? (
                <div className="min-w-0">
                  <div className="flex items-center gap-3 sm:flex-col sm:items-start sm:gap-0">
                    <p className="type-stat shrink-0 text-5xl text-gold tabular-nums">
                      {rate}%
                    </p>
                    <p className="text-sm leading-snug text-ink">{rateLabel}</p>
                  </div>
                  <p className="mt-1 type-mono text-xs leading-snug text-ink-secondary">
                    {rateScope}
                  </p>
                </div>
              ) : null}
              <div className="min-w-0">
                <p className="max-w-[68ch] text-sm leading-snug text-ink sm:text-base">
                  <FactText text={comparison} />
                </p>
                {bestSurvivorLine ? (
                  <p className="mt-1 max-w-[68ch] text-sm leading-snug text-ink-secondary sm:text-base">
                    <FactText text={bestSurvivorLine} />
                  </p>
                ) : null}
              </div>
            </div>
          </div>
          <a
            href="#company-you-keep"
            className="inline-flex min-h-11 shrink-0 items-center self-start rounded-full border border-hairline px-4 text-center text-xs font-bold text-ink transition-colors duration-[var(--duration-fast)] hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus)] type-mono"
          >
            {copy.history.highlight.link}
          </a>
        </div>
      </section>
    </div>
  );
}
