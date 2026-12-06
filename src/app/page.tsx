"use client";

import type { ReactNode } from "react";
import { useSnapshot } from "@/context/SnapshotContext";
import { StickySectionRail } from "@/components/layout/StickySectionRail";
import type { SnapshotMode, TrendIndicator } from "@/types/snapshot";

type StandingRow = {
  pos: string;
  club: string;
  gp: string;
  gd: string;
  pts: string;
  record?: string;
};

const UNITED_RECORD_PRE = "1 W · 5 D · 7 L · 15 GF · 29 GA";
const UNITED_RECORD_POST = "2 W · 5 D · 7 L · 17 GF · 29 GA";

const STANDINGS: Record<SnapshotMode, StandingRow[]> = {
  pre_match: [
    { pos: "15", club: "Leeds United", gp: "13", gd: "−8", pts: "12" },
    { pos: "16", club: "Coventry City", gp: "13", gd: "−9", pts: "11" },
    { pos: "17", club: "Wolverhampton", gp: "13", gd: "−11", pts: "10" },
    { pos: "18", club: "Burnley", gp: "13", gd: "−13", pts: "9" },
    {
      pos: "19",
      club: "Manchester United",
      gp: "13",
      gd: "−14",
      pts: "8",
      record: UNITED_RECORD_PRE,
    },
    { pos: "20", club: "Sunderland", gp: "13", gd: "−16", pts: "7" },
  ],
  post_coventry: [
    { pos: "15", club: "Leeds United", gp: "13", gd: "−8", pts: "12" },
    { pos: "16", club: "Coventry City", gp: "14", gd: "−11", pts: "11" },
    {
      pos: "17",
      club: "Manchester United",
      gp: "14",
      gd: "−12",
      pts: "11",
      record: UNITED_RECORD_POST,
    },
    { pos: "18", club: "Wolverhampton", gp: "13", gd: "−11", pts: "10" },
    { pos: "19", club: "Burnley", gp: "13", gd: "−13", pts: "9" },
    { pos: "20", club: "Sunderland", gp: "13", gd: "−16", pts: "7" },
  ],
};

function TrendBadge({ trend }: { trend: TrendIndicator }) {
  const arrow =
    trend.direction === "down" ? "↓" : trend.direction === "up" ? "↑" : "→";
  const text =
    trend.direction === "up"
      ? `${trend.value} ${trend.label.toLowerCase()}`
      : trend.value;

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--trend-positive-border)] bg-positive-bg px-2.5 py-1 text-xs font-bold whitespace-nowrap text-positive type-mono">
      <span aria-hidden="true">{arrow}</span>
      {text}
    </span>
  );
}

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

function StatCard({
  label,
  value,
  note,
  trend,
  tone = "default",
}: {
  label: string;
  value: string;
  note?: ReactNode;
  trend?: TrendIndicator;
  tone?: "default" | "alarm" | "gold";
}) {
  const toneClass =
    tone === "alarm"
      ? "text-alarm"
      : tone === "gold"
        ? "text-gold"
        : "text-ink";

  return (
    <div className="bento-card flex flex-col justify-between gap-6 p-5 sm:p-6">
      <p className="type-eyebrow">{label}</p>
      <div>
        <p className={`type-stat ${toneClass}`}>{value}</p>
        {trend ? (
          <p className="mt-3">
            <TrendBadge trend={trend} />
          </p>
        ) : null}
        {note ? (
          <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
            {note}
          </p>
        ) : null}
      </div>
    </div>
  );
}

export default function Home() {
  const { mode, snapshot, isPresentDay } = useSnapshot();
  const standings = STANDINGS[mode];
  const united =
    standings.find((row) => row.club === "Manchester United") ?? standings[0];
  const [relegation, position, points] = snapshot.metrics;

  const collapseIntro = isPresentDay
    ? `${snapshot.heroLead} The table now records 17th, eleven points and a green trend on the survival line.`
    : `${snapshot.heroLead} The archive begins with the number nobody at Old Trafford wanted to read.`;

  const tableIntro = isPresentDay
    ? "Matchday 14 standings · the bottom six. United's 2–0 win over Coventry lifts them to 17th."
    : "Matchday 13 standings · the bottom six. United's full record sits inside the club cell so the table survives every screen.";

  const clock = isPresentDay
    ? {
        caption:
          "Time since the last league victory. Present day · Manchester United 2–0 Coventry City.",
        values: ["00", "00", "00", "00"],
      }
    : {
        caption:
          "Time since the last league victory. 30 August 2026 · Manchester United 5–2 Ipswich Town.",
        values: ["97", "04", "12", "38"],
      };

  const lastFixture = isPresentDay
    ? {
        result: "Manchester United 2–0 Coventry City",
        meta: "Old Trafford · Survival interrupted",
      }
    : {
        result: "Newcastle United 2–1 Manchester United",
        meta: "St. James' Park · Another defeat",
      };

  const nextFixture = isPresentDay
    ? {
        result: "Next fixture to be confirmed",
        meta: "Premier League · Matchday 15",
      }
    : {
        result: "Manchester United v Coventry City",
        meta: "Old Trafford · No margin left",
      };

  const screamStats: [string, string][] = isPresentDay
    ? [
        ["2–0", "Last result, at Old Trafford"],
        ["11", "Points on the board"],
        ["10", "Goals conceded in three matches"],
        [relegation.value, "Chance of relegation"],
        ["1921", "Last manager to start this badly"],
        ["£350M", "Modelled exposure"],
      ]
    : [
        ["11", "League games without a win"],
        ["5–2", "Last three points, at Ipswich"],
        ["10", "Goals conceded in three matches"],
        [relegation.value, "Chance of relegation"],
        ["1921", "Last manager to start this badly"],
        ["£350M", "Modelled exposure"],
      ];

  return (
    <div className="site-shell min-h-dvh">
      <StickySectionRail />

      <main className="pt-[var(--chrome-offset)] min-[1100px]:pl-[calc(var(--rail-width)+var(--space-16))]">
        <div className="mx-auto w-full max-w-[var(--content-max)] px-[var(--page-gutter)]">
          <section
            id="section-collapse"
            aria-labelledby="collapse-title"
            className="scroll-mt-[var(--chrome-offset)] border-t border-hairline py-16 first:border-t-0 sm:py-24"
          >
            <SectionHeading
              id="collapse-title"
              eyebrow="01 // The Opta supercomputer forecast"
              title="The Unthinkable Collapse"
              intro={collapseIntro}
            />

            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard
                label={relegation.label}
                value={relegation.value}
                trend={relegation.trend}
                tone="alarm"
                note={
                  isPresentDay
                    ? "Down from 41.3% at matchday 13."
                    : "Opta // Sims: 10,000"
                }
              />
              <StatCard
                label={position.label}
                value={position.value}
                trend={position.trend}
                note={
                  isPresentDay
                    ? "Up from 19th before the Coventry result."
                    : "14.6% likelihood of finishing in the bottom three."
                }
              />
              <StatCard
                label={points.label}
                value={points.value}
                tone="gold"
                note={
                  isPresentDay
                    ? "Three points gained against Coventry City."
                    : "A single point below the survival target."
                }
              />
            </div>

            <div className="bento-card mt-4 grid gap-6 p-6 sm:p-8 lg:grid-cols-[1.3fr_1fr]">
              <p className="type-editorial max-w-[30ch] text-2xl leading-snug text-ink sm:text-3xl">
                Football does not care for restoration projects. It keeps a
                ledger, and the ledger is red.
              </p>
              <dl className="grid grid-cols-3 gap-4 border-t border-hairline pt-6 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-8">
                <div>
                  <dt className="type-eyebrow">Played</dt>
                  <dd className="type-stat mt-2 text-ink">{united.gp}</dd>
                </div>
                <div>
                  <dt className="type-eyebrow">Points</dt>
                  <dd className="type-stat mt-2 text-ink">{united.pts}</dd>
                </div>
                <div>
                  <dt className="type-eyebrow">Place</dt>
                  <dd className="type-stat mt-2 text-alarm">{united.pos}th</dd>
                </div>
              </dl>
            </div>
          </section>

          <section
            id="section-radar"
            aria-labelledby="radar-title"
            className="scroll-mt-[var(--chrome-offset)] border-t border-hairline py-16 sm:py-24"
          >
            <SectionHeading
              id="radar-title"
              eyebrow="02 // Crisis radar"
              title="A Season In Freefall"
              intro="Four readings from the wreckage: time, trajectory, precedent and what comes next."
            />

            <div className="grid gap-4 lg:grid-cols-12">
              <article className="bento-card p-6 lg:col-span-7">
                <p className="type-eyebrow">Clock of Despair</p>
                <h3 className="mt-3 text-3xl text-ink">Time Since Victory</h3>
                <p className="mt-3 max-w-[42ch] text-sm leading-relaxed text-ink-secondary">
                  {clock.caption}
                </p>
                <div className="mt-8 grid grid-cols-4 gap-2">
                  {clock.values.map((value, index) => {
                    const label = ["Days", "Hours", "Minutes", "Seconds"][
                      index
                    ];

                    return (
                      <div
                        key={label}
                        className="rounded-[12px] border border-hairline bg-surface-elevated p-3"
                      >
                        <p className="type-stat text-3xl text-ink sm:text-4xl">
                          {value}
                        </p>
                        <p className="type-eyebrow mt-2">{label}</p>
                      </div>
                    );
                  })}
                </div>
              </article>

              <article className="bento-card p-6 lg:col-span-5">
                <p className="type-eyebrow">The 40-Point Mountain</p>
                <h3 className="mt-3 text-3xl text-ink">Pace Against Survival</h3>
                <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                  Current output against the pace needed from the remaining 25
                  fixtures.
                </p>
                <dl className="mt-8 grid gap-4">
                  <div className="flex items-end justify-between gap-4">
                    <dt className="text-sm text-ink-secondary">Current pace</dt>
                    <dd className="type-stat text-4xl text-alarm">0.62</dd>
                  </div>
                  <div className="h-px bg-[var(--track)]" />
                  <div className="flex items-end justify-between gap-4">
                    <dt className="text-sm text-ink-secondary">Required pace</dt>
                    <dd className="type-stat text-4xl text-gold">1.28</dd>
                  </div>
                </dl>
              </article>

              <article className="bento-card p-6 lg:col-span-4">
                <p className="type-eyebrow">Pochettino&apos;s record</p>
                <p className="type-stat mt-4 text-6xl text-alarm">10</p>
                <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                  Goals conceded in his first three league matches. The first
                  United manager to lose his opening three since 1921.
                </p>
              </article>

              <article className="bento-card p-6 lg:col-span-8">
                <p className="type-eyebrow">Fixture polarity</p>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-[12px] border border-hairline bg-surface-elevated p-4">
                    <p className="type-eyebrow">Last</p>
                    <p className="mt-2 font-semibold text-ink">
                      {lastFixture.result}
                    </p>
                    <p className="mt-1 text-sm text-ink-secondary">
                      {lastFixture.meta}
                    </p>
                  </div>
                  <div className="rounded-[12px] border border-hairline bg-surface-elevated p-4">
                    <p className="type-eyebrow">Next</p>
                    <p className="mt-2 font-semibold text-ink">
                      {nextFixture.result}
                    </p>
                    <p className="mt-1 text-sm text-ink-secondary">
                      {nextFixture.meta}
                    </p>
                  </div>
                </div>
              </article>
            </div>
          </section>

          <section
            id="section-abyss"
            aria-labelledby="abyss-title"
            className="scroll-mt-[var(--chrome-offset)] border-t border-hairline py-16 sm:py-24"
          >
            <SectionHeading
              id="abyss-title"
              eyebrow="03 // Forensic financial audit"
              title="The Financial Abyss"
              intro="Projected annual contraction. The numbers move from bad to structural when the club leaves the Premier League's revenue map."
            />

            <div className="rounded-[18px] border border-audit-border bg-audit-canvas p-6 text-audit-ink shadow-[0_24px_60px_-36px_rgba(0,0,0,0.7)] sm:p-10">
              <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <p className="type-eyebrow text-audit-secondary">
                    Relegation scenario
                  </p>
                  <p className="type-stat mt-3 text-6xl text-audit-alarm sm:text-7xl">
                    −£350M
                  </p>
                  <p className="mt-4 max-w-[46ch] text-sm leading-relaxed text-audit-secondary">
                    Modelled exposure across partnerships, broadcast, merit
                    payments, matchday and commercial fallout.
                  </p>
                </div>
                <div className="grid w-full max-w-sm gap-3">
                  {[
                    ["Adidas partnership", "−£42M"],
                    ["Broadcast rights", "−£150M"],
                    ["Merit & prizes", "−£56M"],
                    ["Matchday & hospitality", "−£50M"],
                    ["Commercial fallout", "−£52M"],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="flex items-center justify-between gap-4 border-b border-audit-border pb-2 text-sm"
                    >
                      <span className="text-audit-secondary">{label}</span>
                      <span className="font-bold text-audit-ink type-mono">
                        {value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-10 grid gap-4 border-t border-audit-border pt-8 sm:grid-cols-2">
                <div>
                  <p className="type-eyebrow text-audit-secondary">
                    Gross debt
                  </p>
                  <p className="type-stat mt-2 text-5xl text-audit-gold">
                    £1.1B
                  </p>
                </div>
                <div>
                  <p className="type-eyebrow text-audit-secondary">
                    Outstanding transfer installments
                  </p>
                  <p className="type-stat mt-2 text-5xl text-audit-gold">
                    £417M
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section
            id="section-table"
            aria-labelledby="table-title"
            className="scroll-mt-[var(--chrome-offset)] border-t border-hairline py-16 sm:py-24"
          >
            <SectionHeading
              id="table-title"
              eyebrow="04 // The drop zone"
              title="Six Places. No Hiding."
              intro={tableIntro}
            />

            <div className="bento-card overflow-hidden">
              <div className="table-shell overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-hairline text-ink-secondary type-eyebrow">
                      <th className="p-4 font-normal">Pos</th>
                      <th className="p-4 font-normal">Club</th>
                      <th className="p-4 text-center font-normal">GP</th>
                      <th className="p-4 text-center font-normal">GD</th>
                      <th className="p-4 text-right font-normal">Pts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map(({ pos, club, gp, gd, pts, record }) => {
                      const isUnited = club === "Manchester United";

                      return (
                        <tr
                          key={club}
                          className={`border-b border-hairline last:border-b-0 ${
                            isUnited ? "bg-soft" : ""
                          }`}
                        >
                          <td className="p-4 tabular-nums type-mono">{pos}</td>
                          <td className="p-4">
                            <span
                              className={
                                isUnited
                                  ? "font-bold text-alarm"
                                  : "font-medium text-ink"
                              }
                            >
                              {club}
                            </span>
                            {isUnited && record ? (
                              <span className="mt-1 block text-xs text-ink-secondary">
                                {record}
                              </span>
                            ) : null}
                          </td>
                          <td className="p-4 text-center tabular-nums type-mono">
                            {gp}
                          </td>
                          <td className="p-4 text-center tabular-nums type-mono">
                            {gd}
                          </td>
                          <td
                            className={`p-4 text-right tabular-nums type-mono ${
                              isUnited ? "font-bold text-alarm" : ""
                            }`}
                          >
                            {pts}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-hairline p-4 text-xs text-ink-secondary type-mono">
                Destination: EFL Championship
              </p>
            </div>
          </section>

          <section
            id="section-flopindex"
            aria-labelledby="flopindex-title"
            className="scroll-mt-[var(--chrome-offset)] border-t border-hairline py-16 sm:py-24"
          >
            <SectionHeading
              id="flopindex-title"
              eyebrow="05 // Squad flop index"
              title="Accountability Gets Personal"
              intro="Season underperformers with match ratings below 6.15 and match-defining blunders."
            />

            <div className="bento-card grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_1.1fr]">
              <div className="grid grid-cols-3 gap-3 self-start border-hairline pb-6 lg:border-r lg:pb-0 lg:pr-8">
                {[
                  "Player",
                  "Position",
                  "Minutes",
                  "Duels won",
                  "Rating",
                  "Def. errors",
                ].map((label) => (
                  <p key={label} className="type-eyebrow">
                    {label}
                  </p>
                ))}
              </div>
              <div>
                <h3 className="text-2xl text-ink">Player-level evidence pending</h3>
                <p className="mt-3 max-w-[52ch] text-sm leading-relaxed text-ink-secondary">
                  The editorial source packet contains no verified player
                  ratings. This index stays empty rather than assigning invented
                  judgments to real players.
                </p>
                <p className="mt-6 inline-flex items-center rounded-full border border-hairline bg-surface-elevated px-3 py-1.5 text-[10px] text-ink-secondary type-mono">
                  Inclusion threshold: season rating below 6.30
                </p>
              </div>
            </div>
          </section>

          <section
            id="section-screams"
            aria-labelledby="screams-title"
            className="scroll-mt-[var(--chrome-offset)] border-t border-hairline py-16 sm:py-24"
          >
            <SectionHeading
              id="screams-title"
              eyebrow="06 // The cursed archive"
              title="Anatomy of Absurdity"
              intro="Six verified statistics from the 2026/27 campaign that border on football fiction."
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
                This is a designed editorial scenario. Figures are reproduced
                from the supplied brief and are not independently verified live
                data.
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
