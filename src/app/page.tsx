"use client";

import copy from "../../docs/design/copy.en.json";
import { useSnapshot } from "@/context/SnapshotContext";
import { StickySectionRail } from "@/components/layout/StickySectionRail";
import { HeroBarometer } from "@/components/sections/HeroBarometer";
import { CrisisRadar } from "@/components/sections/CrisisRadar";
import { FinancialAbyss } from "@/components/sections/FinancialAbyss";
import { CursedArchive } from "@/components/sections/CursedArchive";
import { HistoryHighlight } from "@/components/archive/HistoryHighlight";
import { COLOPHON } from "@/lib/colophon";
import { modelProse } from "@/lib/model-facts";
import {
  currentStats,
  exposureFor,
  groupScreamStats,
  previousStats,
} from "@/lib/season-facts";
import { status } from "@/lib/status";

function SectionHeading({
  eyebrow,
  title,
  intro,
  id,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  id: string;
}) {
  return (
    <header className="mb-10 max-w-3xl sm:mb-14">
      <p className="type-eyebrow">{eyebrow}</p>
      <h2
        id={id}
        className="type-section mt-3 text-ink [text-wrap:balance]"
      >
        {title}
      </h2>
      <p className="mt-5 max-w-[58ch] text-base leading-relaxed text-ink-secondary sm:text-lg">
        {intro}
      </p>
    </header>
  );
}

function Colophon() {
  return (
    <div className="mt-8 max-w-[84ch] border-t border-hairline pt-6 text-sm leading-relaxed text-ink-secondary">
      <p>{COLOPHON.disclaimer}</p>
      <p className="mt-3">{COLOPHON.sources}</p>
      <p className="mt-3">
        Built by{" "}
        <a
          href={COLOPHON.author.portfolio}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-sm text-ink underline decoration-hairline underline-offset-4 transition-colors duration-[var(--duration-fast)] hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus)]"
        >
          {COLOPHON.author.name}
        </a>
        {" · "}
        <a
          href={COLOPHON.author.repository}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-sm text-ink underline decoration-hairline underline-offset-4 transition-colors duration-[var(--duration-fast)] hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus)]"
        >
          Source on GitHub
        </a>
      </p>
    </div>
  );
}

export default function Home() {
  const { snapshot, isPresentDay } = useSnapshot();
  const [relegation] = snapshot.metrics;

  const screamStats = isPresentDay
    ? currentStats(
        status.form.current,
        relegation.value,
        exposureFor(status.form.current),
      )
    : previousStats(
        status.form.previous,
        relegation.value,
        exposureFor(status.form.previous),
      );
  const groupedScreamStats = groupScreamStats(screamStats);

  return (
    <div className="site-shell min-h-dvh">
      <StickySectionRail />

      <main className="pt-[var(--chrome-offset)] min-[1100px]:pl-[calc(var(--rail-width)+var(--space-16))]">
        <div className="mx-auto w-full max-w-[var(--content-max)] px-[var(--page-gutter)]">
          <HeroBarometer />

          <HistoryHighlight />

          <CrisisRadar />

          <FinancialAbyss />

          <CursedArchive />

          <section
            id="section-screams"
            aria-labelledby="screams-title"
            className="scroll-mt-[var(--chrome-offset)] border-t border-hairline py-16 sm:py-24"
          >
            <SectionHeading
              id="screams-title"
              eyebrow="05 // The cursed archive"
              title="Anatomy of Absurdity"
              intro="Four facts verified against the Premier League feed, plus two modelled projections — a season that borders on football fiction."
            />

            <div className="mt-10 space-y-10">
              <section aria-labelledby="screams-observed-title">
                <div className="flex flex-col gap-3 border-t border-hairline pt-5 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="type-eyebrow text-gold">
                      {copy.screams.observedEyebrow}
                    </p>
                    <h3
                      id="screams-observed-title"
                      className="type-display mt-2 text-2xl text-ink sm:text-3xl"
                    >
                      {copy.screams.observedTitle}
                    </h3>
                  </div>
                  <p className="max-w-[48ch] text-sm leading-relaxed text-ink-secondary">
                    {copy.screams.observedNote}
                  </p>
                </div>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  {groupedScreamStats.observed.map(([value, label], index) => (
                    <article
                      key={label}
                      className="bento-card flex items-start justify-between gap-4 p-5 sm:p-6"
                    >
                      <div className="min-w-0">
                        <p
                          className={`type-stat text-4xl sm:text-5xl ${
                            index === 0 ? "text-alarm" : "text-ink"
                          }`}
                        >
                          {value}
                        </p>
                        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                          {label}
                        </p>
                        <p className="mt-3 type-eyebrow text-gold">
                          {copy.screams.observedTag}
                        </p>
                      </div>
                      <span className="type-eyebrow shrink-0">
                        §{String(index + 1).padStart(2, "0")}
                      </span>
                    </article>
                  ))}
                </div>
              </section>

              <section
                aria-labelledby="screams-modelled-title"
                className="rounded-[18px] border border-hairline bg-surface-elevated p-5 sm:p-6"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <p className="type-eyebrow text-alarm">
                      {copy.screams.modelledEyebrow}
                    </p>
                    <h3
                      id="screams-modelled-title"
                      className="type-display mt-2 text-2xl text-ink sm:text-3xl"
                    >
                      {copy.screams.modelledTitle}
                    </h3>
                  </div>
                  <p className="max-w-[48ch] text-sm leading-relaxed text-ink-secondary">
                    {copy.screams.modelledNote}
                  </p>
                </div>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  {groupedScreamStats.modelled.map(([value, label], index) => (
                    <article
                      key={label}
                      className="bento-card flex items-start justify-between gap-4 p-5 sm:p-6"
                    >
                      <div className="min-w-0">
                        <p
                          className={`type-stat text-4xl sm:text-5xl ${
                            index === 0 ? "text-alarm" : "text-ink"
                          }`}
                        >
                          {value}
                        </p>
                        <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                          {label}
                        </p>
                        <p className="mt-3 type-eyebrow text-alarm">
                          {copy.screams.modelledTag}
                        </p>
                      </div>
                      <span className="type-eyebrow shrink-0">
                        §
                        {String(
                          groupedScreamStats.observed.length + index + 1,
                        ).padStart(2, "0")}
                      </span>
                    </article>
                  ))}
                </div>
              </section>
            </div>

            <footer className="mt-14 border-t border-hairline pt-8">
              <p className="type-editorial max-w-[24ch] text-3xl leading-tight text-ink">
                Football. Bloody hell.
              </p>
              <p className="mt-3 type-eyebrow">Sir Alex Ferguson · 26 May 1999</p>
              <p className="mt-8 max-w-[68ch] text-sm leading-relaxed text-ink-secondary">
                {modelProse()}
              </p>
              <Colophon />
              <a
                href="#section-collapse"
                className="mt-6 inline-flex min-h-11 items-center rounded-full border border-hairline px-4 text-[11px] font-bold text-ink transition-colors duration-[var(--duration-fast)] hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus)] type-mono"
              >
                Back to the barometer
              </a>
            </footer>
          </section>
        </div>
      </main>
    </div>
  );
}
