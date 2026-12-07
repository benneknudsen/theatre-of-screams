"use client";

import { useSnapshot } from "@/context/SnapshotContext";
import { StickySectionRail } from "@/components/layout/StickySectionRail";
import { HeroBarometer } from "@/components/sections/HeroBarometer";
import { CrisisRadar } from "@/components/sections/CrisisRadar";
import { FinancialAbyss } from "@/components/sections/FinancialAbyss";
import { CursedArchive } from "@/components/sections/CursedArchive";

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

export default function Home() {
  const { mode, snapshot, isPresentDay } = useSnapshot();
  const [relegation] = snapshot.metrics;
  const modelledExposure = mode === "post_coventry" ? "£210M" : "£350M";

  const screamStats: [string, string][] = isPresentDay
    ? [
        ["3–1", "Last result, at Old Trafford"],
        ["11", "Points on the board after 14 matches"],
        ["7", "Goals conceded in Pochettino's last three matches"],
        [relegation.value, "Simulated chance of relegation"],
        ["2 W · 5 D · 7 L", "Season record after 14 matches"],
        [modelledExposure, "Modelled exposure"],
      ]
    : [
        ["11", "League games without a win"],
        ["5–2", "Last three points: 30 Aug, at home to Ipswich"],
        ["10", "Goals conceded in Pochettino's first three matches"],
        [relegation.value, "Simulated chance of relegation"],
        ["1 W · 5 D · 7 L", "Season record after 13 matches"],
        [modelledExposure, "Modelled exposure"],
      ];

  return (
    <div className="site-shell min-h-dvh">
      <StickySectionRail />

      <main className="pt-[var(--chrome-offset)] min-[1100px]:pl-[calc(var(--rail-width)+var(--space-16))]">
        <div className="mx-auto w-full max-w-[var(--content-max)] px-[var(--page-gutter)]">
          <HeroBarometer />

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
              eyebrow="06 // The cursed archive"
              title="Anatomy of Absurdity"
              intro="Four facts verified against the Premier League feed, plus two modelled projections — a season that borders on football fiction."
            />

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {screamStats.map(([value, label], index) => (
                <article
                  key={label}
                  className="bento-card flex items-start justify-between gap-4 p-5 sm:p-6"
                >
                  <div>
                    <p
                      className={`type-stat text-4xl sm:text-5xl ${
                        index % 3 === 0 ? "text-alarm" : "text-ink"
                      }`}
                    >
                      {value}
                    </p>
                    <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                      {label}
                    </p>
                  </div>
                  <span className="type-eyebrow">
                    §{String(index + 1).padStart(2, "0")}
                  </span>
                </article>
              ))}
            </div>

            <footer className="mt-14 border-t border-hairline pt-8">
              <p className="type-editorial max-w-[24ch] text-3xl leading-tight text-ink">
                Football. Bloody hell.
              </p>
              <p className="mt-3 type-eyebrow">Sir Alex Ferguson · 26 May 1999</p>
              <p className="mt-8 max-w-[68ch] text-sm leading-relaxed text-ink-secondary">
                Match statistics, standings and squad records are verified via
                the official Premier League API for the 2026/27 campaign.
                Relegation odds come from The Screams Model: a Poisson goal
                model fitted on this season and last, weighted half as heavily
                per 20 matchdays of age, and calibrated against the league
                average — 13 games carry little signal, so it keeps 30% of the
                raw edge. It gives 46% before Coventry and 38% after. Take this
                season&apos;s goals at face value and the same method says 84%;
                treat every club as equal and it says 52%. Opta publishes 39.4%
                and Sky Sports 48%, both before kick-off. Balance-sheet figures
                are from the club&apos;s audited FY2025 accounts; the revenue
                contraction is a modelled downside case, not club guidance.
              </p>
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
