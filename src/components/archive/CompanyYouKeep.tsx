import copy from "../../../docs/design/copy.en.json";
import { copyFacts, fillTemplate } from "@/lib/copy-facts";
import { splitFactNumbers } from "@/lib/fact-tokens";
import { simulation } from "@/lib/simulation";
import { status } from "@/lib/status";

import { useSnapshot } from "@/context/SnapshotContext";
import {
  history,
  historyHighlight,
  historySnapshotMatches,
} from "@/lib/history";

export function CompanyYouKeep() {
  const { isPresentDay, data } = useSnapshot();
  const selected = isPresentDay ? history : history.previous;
  const matches = historySnapshotMatches(selected, data);
  const highlight = matches ? historyHighlight(selected, data) : null;
  const COPY_FACTS = copyFacts(
    status,
    simulation,
    "en-GB",
    undefined,
    selected ?? null,
  );

  // The exception line names the two best counter-examples, so its shape
  // follows how many there are: none — every club at or below the line
  // went down, and there is no exception to name; one — a single club, no
  // "while …" clause and singular "1 club"; two or more — the pair form
  // (F3). Filling the pair template with one club would print an empty
  // name and an empty finishing position.
  const exceptionCount = highlight
    ? Number(COPY_FACTS.historyExceptionSeasonCount)
    : 0;
  const exceptionLine = !highlight
    ? null
    : exceptionCount >= 2
      ? fillTemplate(copy.history.exception, COPY_FACTS)
      : exceptionCount === 1
        ? fillTemplate(copy.history.exceptionOne, COPY_FACTS)
        : null;

  const LINES = highlight
    ? [
        fillTemplate(copy.history.currentLine, COPY_FACTS),
        fillTemplate(copy.history.baseRate, COPY_FACTS),
        fillTemplate(copy.history.lastSeasonUnited, COPY_FACTS),
        fillTemplate(copy.history.lastSeasonBottom, COPY_FACTS),
        ...(exceptionLine ? [exceptionLine] : []),
      ]
    : [];
  return (
    <article
      id="company-you-keep"
      className="bento-card mt-10 scroll-mt-[var(--chrome-offset)] p-6 sm:p-8"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h3 className="type-display text-2xl text-ink sm:text-3xl">
          {copy.history.title}
        </h3>
        <p className="type-mono text-xs text-ink-tertiary">
          <a className="inline-flex min-h-11 items-center" href="https://www.premierleague.com/en/tables/premier-league">Historical results · Premier League tables ↗</a>
        </p>
      </header>

      {!matches ? (
        <p className="mt-5 max-w-[68ch] text-sm leading-relaxed text-ink-secondary">
          {copy.history.mismatch}
        </p>
      ) : !highlight ? (
        <p className="mt-5 max-w-[68ch] text-sm leading-relaxed text-ink-secondary">
          {copy.history.noComparable}
        </p>
      ) : (
        <>
          <ul className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {LINES.map((line) => (
              <li
                key={line}
                className="type-body text-balance border-t border-hairline pt-3 text-sm leading-relaxed text-ink/85 sm:text-base"
              >
                {splitFactNumbers(line).map((token, index) =>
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
          <aside className="mt-6 border-t border-hairline pt-4 text-sm text-ink-secondary">
            <h4 className="font-semibold text-ink">{copy.history.christmasTitle}</h4>
            <p>{fillTemplate(copy.history.christmas, COPY_FACTS)}</p>
            <p className="mt-2 flex flex-wrap gap-4 underline">
              <a className="inline-flex min-h-11 items-center" href="https://www.premierleague.com/en/news/4200102">Premier League history</a>
              <a className="inline-flex min-h-11 items-center" href="https://www.premierleague.com/en/news/4797095">Christmas table</a>
              <a className="inline-flex min-h-11 items-center" href="https://www.premierleague.com/en/news/4632497">Wolves’ outcome</a>
            </p>
          </aside>
          {selected?.samePosition ? (
            <section className="mt-6 border-t border-hairline pt-4 text-sm leading-relaxed text-ink-secondary">
              <h4 className="font-semibold text-ink">
                {fillTemplate(copy.history.samePosition.title, COPY_FACTS)}
              </h4>
              <p className="mt-2">
                {fillTemplate(copy.history.samePosition.line, COPY_FACTS)}
              </p>
              <p className="mt-2 type-mono text-xs text-ink-tertiary">
                {copy.history.samePosition.note}
              </p>
            </section>
          ) : null}
          {selected?.halfway ? (
            <section className="mt-6 border-t border-hairline pt-4 text-sm leading-relaxed text-ink-secondary">
              <h4 className="font-semibold text-ink">
                {fillTemplate(copy.history.halfway.title, COPY_FACTS)}
              </h4>
              <p className="mt-2">
                {fillTemplate(copy.history.halfway.line, COPY_FACTS)}
              </p>
              {selected.halfway.unknownExcluded === 1 ? (
                <p className="mt-2">
                  {fillTemplate(copy.history.halfway.excludedOne, COPY_FACTS)}
                </p>
              ) : selected.halfway.unknownExcluded > 0 ? (
                <p className="mt-2">
                  {fillTemplate(copy.history.halfway.excluded, COPY_FACTS)}
                </p>
              ) : null}
              <p className="mt-2 type-mono text-xs text-ink-tertiary">
                {fillTemplate(copy.history.halfway.note, COPY_FACTS)}
              </p>
            </section>
          ) : null}
        </>
      )}
    </article>
  );
}
