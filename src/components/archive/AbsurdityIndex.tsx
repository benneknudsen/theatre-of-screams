"use client";

import { useSnapshot } from "@/context/SnapshotContext";
import { absurdFacts } from "@/lib/absurd-facts";
import { splitFactNumbers } from "@/lib/fact-tokens";
import { simulation } from "@/lib/simulation";
import { squad } from "@/lib/squad";
import { status } from "@/lib/status";

/**
 * Derived absurdities for the archive. Every line is computed by `absurdFacts`
 * from the snapshot the archive is showing, so the matchday-13 view never
 * states a result that had not been played. A refreshed feed rewrites the block
 * without anyone touching this file. No effects.
 */
export function AbsurdityIndex() {
  const { mode } = useSnapshot();
  const facts = absurdFacts(status, simulation, squad, mode);

  return (
    <article className="bento-card mt-10 p-6 sm:p-8">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 className="type-display text-2xl text-ink sm:text-3xl">
          The absurdity index
        </h2>
        <p className="type-mono text-[10px] text-ink-tertiary">
          Derived from the feed · nothing invented
        </p>
      </header>

      <ul className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {facts.map((fact) => (
          <li
            key={fact}
            className="type-body text-balance border-t border-hairline pt-3 text-sm leading-relaxed text-ink/85 sm:text-base"
          >
            {splitFactNumbers(fact).map((token, index) =>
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
          </li>
        ))}
      </ul>
    </article>
  );
}
