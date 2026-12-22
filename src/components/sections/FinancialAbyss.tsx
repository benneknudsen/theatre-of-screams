"use client";

import { useState } from "react";
import { useSnapshot } from "@/context/SnapshotContext";
import copy from "../../../docs/design/copy.en.json";
import {
  LossWaterfall,
  SCENARIO_TOTALS,
  formatFullMillions,
  formatMillions,
  formatRelief,
  largestLossId,
  scenarioValue,
  type AbyssScenario,
} from "@/components/abyss/LossWaterfall";
import { ClubFinances } from "@/components/abyss/ClubFinances";
import { principalLossesFor } from "@/lib/principal-losses";
import { reliefFor } from "@/lib/season-facts";
import { copyFacts, fillTemplate, scenarioFacts } from "@/lib/copy-facts";
import { simulation } from "@/lib/simulation";
import { status } from "@/lib/status";

const COPY_FACTS = copyFacts(status, simulation);

const SCENARIO_OPTIONS: { id: AbyssScenario; label: string }[] = [
  { id: "relegation", label: copy.finance.scenario },
  { id: "mitigation", label: copy.finance.comparison },
];

const BALANCE_FIGURES = [
  { value: fillTemplate(copy.finance.debt, COPY_FACTS), label: copy.finance.debtLabel },
  { value: fillTemplate(copy.finance.netDebt, COPY_FACTS), label: copy.finance.netDebtLabel },
  {
    value: fillTemplate(copy.finance.installments, COPY_FACTS),
    label: copy.finance.installmentsLabel,
  },
  {
    value: fillTemplate(copy.finance.contingent, COPY_FACTS),
    label: copy.finance.contingentLabel,
  },
];

export function FinancialAbyss() {
  const { mode } = useSnapshot();
  const [scenario, setScenario] = useState<AbyssScenario>("relegation");
  const [hasCompared, setHasCompared] = useState(false);

  const viewedEntry =
    mode === "current" ? status.form.current : status.form.previous;
  const viewedFacts =
    mode === "current"
      ? COPY_FACTS
      : {
          ...COPY_FACTS,
          ordinalPosition: COPY_FACTS.previousOrdinalPosition,
          position: COPY_FACTS.previousPosition,
        };
  const losses = principalLossesFor(viewedFacts);
  const relief = reliefFor(viewedEntry);
  const hasResultRelief = relief > 0;
  const effectiveScenario: AbyssScenario = hasResultRelief
    ? "relegation"
    : scenario;
  const largestId = largestLossId(losses, effectiveScenario);
  const total = SCENARIO_TOTALS[effectiveScenario] - relief;

  const scenarioName =
    effectiveScenario === "mitigation"
      ? copy.finance.comparison
      : copy.finance.scenario;
  const lastMatch = status.lastMatch;
  const outcomeWord =
    lastMatch?.goalsFor == null || lastMatch?.goalsAgainst == null
      ? "match"
      : lastMatch.goalsFor > lastMatch.goalsAgainst
        ? "win"
        : lastMatch.goalsFor === lastMatch.goalsAgainst
          ? "draw"
          : "defeat";
  const noteText = hasResultRelief
    ? `Exposure is already shown net of the ${formatRelief(relief)} result relief, so no further mitigation is applied.`
    : mode === "current"
      ? `No result relief applies to the matchday ${status.gameweek} ${outcomeWord}, so exposure is shown gross.`
      : hasCompared
        ? fillTemplate(copy.finance.modeNoteActive, { scenario: scenarioName })
        : copy.finance.modeNote;

  return (
    <section
      id="section-abyss"
      aria-labelledby="abyss-title"
      className="scroll-mt-[var(--chrome-offset)] border-t border-hairline py-16 sm:py-24"
    >
      <div className="relative overflow-hidden border border-[var(--audit-border)] bg-[var(--audit-bg)] p-6 text-[var(--audit-text)] shadow-[0_24px_60px_-36px_rgba(0,0,0,0.7)] sm:p-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "repeating-linear-gradient(90deg, transparent 0, transparent 119px, rgba(255,255,255,0.025) 119px, rgba(255,255,255,0.025) 120px)",
          }}
        />

        <div className="relative">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div>
              <p className="type-eyebrow text-[var(--audit-alarm)]">
                {copy.finance.eyebrow}
              </p>
              <h2
                id="abyss-title"
                className="type-section mt-4 max-w-[9ch] text-[var(--audit-text)]"
              >
                {copy.finance.title}
              </h2>
            </div>

            <div className="lg:text-right">
              <span className="type-mono text-xs text-[var(--audit-secondary)]">
                {copy.finance.summary}
              </span>
              <p className="mt-3 type-display text-[clamp(4.5rem,9vw,8.5rem)] leading-[0.8] whitespace-nowrap text-[var(--audit-alarm)] tabular-nums">
                {formatMillions(total)}
              </p>
              <p className="mt-3 type-mono text-xs text-[var(--audit-secondary)]">
                {formatFullMillions(total)} modelled
              </p>
              {hasResultRelief ? (
                <p className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[var(--audit-positive-border)] bg-[var(--audit-positive-bg)] px-3 py-1 text-xs font-bold text-[var(--audit-positive)] type-mono">
                  <span aria-hidden="true">↑</span>{" "}
                  {formatRelief(relief)} Exposure Relief
                </p>
              ) : null}
            </div>
          </div>

          <div className="mt-10 grid gap-6 border-y border-[var(--audit-border)] py-5 lg:grid-cols-[minmax(280px,0.7fr)_1fr] lg:items-center">
            {hasResultRelief ? (
              <p className="rounded-[18px] border border-[var(--audit-border)] bg-[var(--audit-surface)] p-4 text-xs leading-snug text-[var(--audit-secondary)] type-mono">
                Category split pending — the brief supplies the net total only.
              </p>
            ) : (
              <div
                role="group"
                aria-label={copy.finance.compareLabel}
                className="grid gap-1 rounded-[18px] border border-[var(--audit-border)] bg-[var(--audit-surface)] p-1 min-[420px]:grid-cols-2"
              >
                {SCENARIO_OPTIONS.map((option) => {
                  const isActive = effectiveScenario === option.id;

                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setScenario(option.id);
                        setHasCompared(true);
                      }}
                      className={`min-h-11 rounded-[14px] px-3 py-2.5 text-left text-xs leading-snug transition-colors duration-[var(--duration-fast)] ease-[var(--ease-enter)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--audit-alarm)] type-mono ${
                        isActive
                          ? "bg-[var(--audit-text)] text-[var(--audit-bg)]"
                          : "text-[var(--audit-secondary)] hover:bg-[var(--audit-elevated)] hover:text-[var(--audit-text)]"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            )}

            <p
              aria-live="polite"
              className="text-sm leading-relaxed text-[var(--audit-secondary)]"
            >
              {noteText}
            </p>
          </div>

          <LossWaterfall
            categories={losses}
            scenario={effectiveScenario}
          />

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {losses.map((category, index) => {
              const value = scenarioValue(category, effectiveScenario);
              const isLargest = category.id === largestId;

              return (
                <article
                  key={category.id}
                  className={`flex min-h-[208px] flex-col rounded-[18px] border border-[var(--audit-border)] p-5 transition-colors duration-[var(--duration-fast)] hover:border-[var(--audit-border-strong)] sm:p-6 ${
                    isLargest
                      ? "bg-[var(--audit-elevated)] sm:col-span-2 lg:col-span-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start lg:gap-x-10 lg:gap-y-3"
                      : "bg-[var(--audit-surface)] lg:col-span-1"
                  }`}
                >
                  <div
                    className={`flex items-start justify-between gap-4 ${
                      isLargest ? "lg:justify-start lg:gap-3" : ""
                    }`}
                  >
                    <h3 className="max-w-[25ch] text-base leading-snug text-[var(--audit-text)] normal-case">
                      {category.label}
                    </h3>
                    <span className="type-mono text-xs text-[var(--audit-tertiary)]">
                      A.{String(index + 1).padStart(2, "0")}
                    </span>
                  </div>
                  <strong
                    className={`mt-6 block type-mono text-[clamp(1.4rem,2.5vw,2.15rem)] leading-none font-bold tracking-[0.005em] whitespace-nowrap ${
                      isLargest
                        ? "text-[var(--audit-gold)] lg:col-start-2 lg:row-start-1 lg:mt-0 lg:text-right"
                        : "text-[var(--audit-alarm)]"
                    }`}
                  >
                    {formatMillions(value)}
                  </strong>
                  <p
                    className={`mt-2 type-mono text-xs text-[var(--audit-secondary)] ${
                      isLargest
                        ? "lg:col-start-2 lg:row-start-2 lg:mt-0 lg:text-right"
                        : ""
                    }`}
                  >
                    {formatFullMillions(value)}
                  </p>
                  <p
                    className={`mt-auto pt-6 text-sm leading-relaxed text-[var(--audit-secondary)] ${
                      isLargest
                        ? "lg:col-start-1 lg:row-start-2 lg:mt-0 lg:max-w-[70ch] lg:pt-0"
                        : ""
                    }`}
                  >
                    {category.detail}
                  </p>
                </article>
              );
            })}
          </div>

          <div className="mt-10 grid gap-8 border-t border-[var(--audit-border-strong)] pt-8 sm:grid-cols-2 lg:grid-cols-[1.4fr_0.8fr_0.8fr_0.8fr_0.8fr] lg:items-end">
            <div>
              <p className="type-eyebrow text-[var(--audit-alarm)]">
                Debt warning
              </p>
              <h3 className="mt-3 max-w-[18ch] type-editorial text-[2rem] leading-[1.15] text-[var(--audit-text)] normal-case">
                {copy.finance.debtTitle}
              </h3>
              <p className="mt-4 text-sm leading-relaxed text-[var(--audit-secondary)]">
                {fillTemplate(copy.finance.debtBody, COPY_FACTS)}
              </p>
            </div>

            {BALANCE_FIGURES.map((figure) => (
              <div
                key={figure.label}
                className="border-t border-[var(--audit-border)] pt-6 lg:border-t-0 lg:border-l lg:border-[var(--audit-border)] lg:pt-0 lg:pl-6"
              >
                <span className="block type-display text-[clamp(3rem,5vw,5rem)] leading-[0.9] text-[var(--audit-text)]">
                  {figure.value}
                </span>
                <span className="mt-3 block type-mono text-xs text-[var(--audit-secondary)]">
                  {figure.label}
                </span>
              </div>
            ))}
          </div>

          <ClubFinances />

          <p className="mt-6 text-xs leading-relaxed text-[var(--audit-tertiary)]">
            {fillTemplate(copy.finance.exposureNote, scenarioFacts(viewedFacts, effectiveScenario))}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-[var(--audit-tertiary)]">
            {copy.finance.kit} · {fillTemplate(copy.finance.kitBody, COPY_FACTS)}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-[var(--audit-tertiary)]">
            {copy.finance.sourceNote}{" "}
            <a className="inline-flex min-h-11 items-center underline" href="https://www.sec.gov/Archives/edgar/data/1549107/000110465925091251/manu-20250630x20f.htm">FY2025 note 24</a>
            {" · "}
            <a className="inline-flex min-h-11 items-center underline" href="https://www.sec.gov/Archives/edgar/data/1549107/000110465926110384/manu-20260630x20f.htm">FY2026 Form 20-F</a>
          </p>
        </div>
      </div>
    </section>
  );
}
