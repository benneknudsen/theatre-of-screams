import copy from "../../../docs/design/copy.en.json";
import {
  UNITED_FINANCE_SOURCES,
  UNITED_FY2026_ACTUALS,
  UNITED_FY2027_GUIDANCE,
  formatGuidanceRange,
  formatMillions,
} from "@/lib/club-finances";
import { copyFacts, fillTemplate } from "@/lib/copy-facts";
import { simulation } from "@/lib/simulation";
import { status } from "@/lib/status";

const COPY_FACTS = copyFacts(status, simulation);

const FINANCES_COPY = {
  eyebrow: fillTemplate(copy.finance.finances.eyebrow, COPY_FACTS),
  title: fillTemplate(copy.finance.finances.title, COPY_FACTS),
  body: fillTemplate(copy.finance.finances.body, COPY_FACTS),
  disclaimer: fillTemplate(copy.finance.finances.disclaimer, COPY_FACTS),
  caption: fillTemplate(copy.finance.finances.caption, COPY_FACTS),
  metricLabel: fillTemplate(copy.finance.finances.metricLabel, COPY_FACTS),
  valueLabel: fillTemplate(copy.finance.finances.valueLabel, COPY_FACTS),
  periodLabel: fillTemplate(copy.finance.finances.periodLabel, COPY_FACTS),
  sourceLabel: fillTemplate(copy.finance.finances.sourceLabel, COPY_FACTS),
  revenueLabel: fillTemplate(copy.finance.finances.revenueLabel, COPY_FACTS),
  netLossLabel: fillTemplate(copy.finance.finances.netLossLabel, COPY_FACTS),
  guidanceLabel: fillTemplate(copy.finance.finances.guidanceLabel, COPY_FACTS),
  periodActual: fillTemplate(copy.finance.finances.periodActual, COPY_FACTS),
  periodGuidance: fillTemplate(copy.finance.finances.periodGuidance, COPY_FACTS),
  resultsLabel: fillTemplate(copy.finance.finances.resultsLabel, COPY_FACTS),
  annualReportLabel: fillTemplate(copy.finance.finances.annualReportLabel, COPY_FACTS),
  q1ResultsLabel: fillTemplate(copy.finance.finances.q1ResultsLabel, COPY_FACTS),
};

const RESULTS_RELEASE_URL =
  UNITED_FINANCE_SOURCES[UNITED_FY2026_ACTUALS.resultsRelease.sourceId];
const ANNUAL_REPORT_URL =
  UNITED_FINANCE_SOURCES[UNITED_FY2026_ACTUALS.revenue.sourceId];

const FINANCE_ROWS = [
  {
    metric: FINANCES_COPY.revenueLabel,
    value: formatMillions(UNITED_FY2026_ACTUALS.revenue.millions),
    period: FINANCES_COPY.periodActual,
    sourceLabel: FINANCES_COPY.resultsLabel,
    href: RESULTS_RELEASE_URL,
  },
  {
    metric: FINANCES_COPY.netLossLabel,
    value: formatMillions(UNITED_FY2026_ACTUALS.netLoss.thousands / 1_000),
    period: FINANCES_COPY.periodActual,
    sourceLabel: FINANCES_COPY.resultsLabel,
    href: RESULTS_RELEASE_URL,
  },
  {
    metric: FINANCES_COPY.guidanceLabel,
    value: formatGuidanceRange(
      UNITED_FY2027_GUIDANCE.lowMillions,
      UNITED_FY2027_GUIDANCE.highMillions,
    ),
    period: FINANCES_COPY.periodGuidance,
    sourceLabel: FINANCES_COPY.q1ResultsLabel,
    href: UNITED_FINANCE_SOURCES[UNITED_FY2027_GUIDANCE.sourceId],
  },
];

const LINK_CLASSES =
  "inline-flex min-h-11 touch-manipulation items-center text-[var(--audit-text)] underline decoration-[var(--audit-border-strong)] underline-offset-4 transition-colors duration-[var(--duration-fast)] ease-[var(--ease-enter)] hover:text-[var(--audit-alarm)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--audit-alarm)]";

export function ClubFinances() {
  return (
    <aside
      aria-labelledby="club-finances-title"
      className="mt-10 border border-[var(--audit-border)] bg-[var(--audit-surface)] p-5 sm:p-6"
    >
      <p className="type-eyebrow text-[var(--audit-alarm)]">
        {FINANCES_COPY.eyebrow}
      </p>
      <h3
        id="club-finances-title"
        className="mt-3 max-w-[24ch] type-editorial text-[2rem] leading-[1.15] text-[var(--audit-text)] normal-case"
      >
        {FINANCES_COPY.title}
      </h3>
      <p className="mt-4 max-w-[70ch] text-sm leading-relaxed text-[var(--audit-secondary)]">
        {FINANCES_COPY.body}
      </p>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs leading-relaxed type-mono">
        <a
          href={RESULTS_RELEASE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={LINK_CLASSES}
        >
          {FINANCES_COPY.resultsLabel}
        </a>
        <span aria-hidden="true" className="text-[var(--audit-tertiary)]">
          ·
        </span>
        <a
          href={ANNUAL_REPORT_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={LINK_CLASSES}
        >
          {FINANCES_COPY.annualReportLabel}
        </a>
      </p>

      <div className="mt-5 sm:hidden">
        <p className="whitespace-normal pb-3 text-xs leading-relaxed text-[var(--audit-tertiary)]">
          {FINANCES_COPY.caption}
        </p>
        <ul className="border-t border-[var(--audit-border-strong)]">
          {FINANCE_ROWS.map((row) => (
            <li
              key={row.metric}
              className="border-b border-[var(--audit-border)] py-3 last:border-b-0"
            >
              <p className="text-sm leading-snug text-[var(--audit-text)]">
                {row.metric}
              </p>
              <p className="mt-1 whitespace-normal type-mono text-sm font-bold text-[var(--audit-text)]">
                {row.value}
              </p>
              <p className="mt-1 text-sm leading-snug text-[var(--audit-secondary)]">
                {row.period}
              </p>
              <a
                href={row.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`${LINK_CLASSES} text-xs type-mono`}
              >
                {row.sourceLabel}
              </a>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-5 hidden sm:block">
        <table className="w-full border-collapse text-left">
          <caption className="whitespace-normal pb-3 text-left text-xs leading-relaxed text-[var(--audit-tertiary)]">
            {FINANCES_COPY.caption}
          </caption>
          <thead>
            <tr className="border-b border-[var(--audit-border-strong)]">
              <th
                scope="col"
                className="py-2 pr-4 type-mono text-[0.6875rem] font-bold text-[var(--audit-secondary)]"
              >
                {FINANCES_COPY.metricLabel}
              </th>
              <th
                scope="col"
                className="py-2 pr-4 type-mono text-[0.6875rem] font-bold text-[var(--audit-secondary)]"
              >
                {FINANCES_COPY.valueLabel}
              </th>
              <th
                scope="col"
                className="py-2 pr-4 type-mono text-[0.6875rem] font-bold text-[var(--audit-secondary)]"
              >
                {FINANCES_COPY.periodLabel}
              </th>
              <th
                scope="col"
                className="py-2 type-mono text-[0.6875rem] font-bold text-[var(--audit-secondary)]"
              >
                {FINANCES_COPY.sourceLabel}
              </th>
            </tr>
          </thead>
          <tbody>
            {FINANCE_ROWS.map((row) => (
              <tr
                key={row.metric}
                className="border-b border-[var(--audit-border)] align-top last:border-b-0"
              >
                <th
                  scope="row"
                  className="py-3 pr-4 text-sm leading-snug font-normal normal-case text-[var(--audit-text)]"
                >
                  {row.metric}
                </th>
                <td className="py-3 pr-4 whitespace-nowrap type-mono text-sm font-bold text-[var(--audit-text)]">
                  {row.value}
                </td>
                <td className="py-3 pr-4 text-sm leading-snug text-[var(--audit-secondary)]">
                  {row.period}
                </td>
                <td className="py-1 pr-1">
                  <a
                    href={row.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${LINK_CLASSES} text-xs type-mono`}
                  >
                    {row.sourceLabel}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-[var(--audit-tertiary)]">
        {FINANCES_COPY.disclaimer}
      </p>
    </aside>
  );
}
