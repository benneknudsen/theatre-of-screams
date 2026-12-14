import copy from "../../../docs/design/copy.en.json";
import { copyFacts, fillTemplate } from "@/lib/copy-facts";
import { splitFactNumbers } from "@/lib/fact-tokens";
import { simulation } from "@/lib/simulation";
import { status } from "@/lib/status";

/**
 * The company-you-keep card (#37): what United's points line at this
 * stage has meant in the completed seasons, every sentence built from
 * `history.json` through the copy templates. The exception is part of
 * the card, not a footnote — a club can stand where United stand and
 * stay up. No snapshot toggle: the history is measured at the present
 * stage, whichever archive view is showing.
 */
const COPY_FACTS = copyFacts(status, simulation);

// The exception line names the two best counter-examples, so its shape
// follows how many there are: none — every club at or below the line
// went down, and there is no exception to name; one — a single club, no
// "while …" clause and singular "1 club"; two or more — the pair form
// (F3). Filling the pair template with one club would print an empty
// name and an empty finishing position.
const exceptionCount = Number(COPY_FACTS.historyExceptionSeasonCount);
const exceptionLine =
  exceptionCount >= 2
    ? fillTemplate(copy.history.exception, COPY_FACTS)
    : exceptionCount === 1
      ? fillTemplate(copy.history.exceptionOne, COPY_FACTS)
      : null;

const LINES = [
  fillTemplate(copy.history.currentLine, COPY_FACTS),
  fillTemplate(copy.history.baseRate, COPY_FACTS),
  fillTemplate(copy.history.lastSeasonUnited, COPY_FACTS),
  fillTemplate(copy.history.lastSeasonBottom, COPY_FACTS),
  ...(exceptionLine ? [exceptionLine] : []),
];

export function CompanyYouKeep() {
  return (
    <article className="bento-card mt-10 p-6 sm:p-8">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h3 className="type-display text-2xl text-ink sm:text-3xl">
          {copy.history.title}
        </h3>
        <p className="type-mono text-[10px] text-ink-tertiary">
          Derived from the feed · nothing invented
        </p>
      </header>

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
    </article>
  );
}
