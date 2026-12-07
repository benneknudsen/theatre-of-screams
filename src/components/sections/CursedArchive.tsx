"use client";

import { useSnapshot } from "@/context/SnapshotContext";
import { AbsurdityIndex } from "@/components/archive/AbsurdityIndex";
import { DropZoneTable } from "@/components/archive/DropZoneTable";
import { SquadFlopIndex } from "@/components/archive/SquadFlopIndex";
import { archiveSummary } from "@/lib/season-facts";
import { status } from "@/lib/status";

const HISTORIC_PPG = 32 / 42;
const SECTION_CLASS =
  "relative scroll-mt-[var(--chrome-offset)] overflow-clip border-t border-hairline py-16 sm:py-24";

function ordinal(value: number) {
  const tens = value % 100;
  const units = value % 10;

  if (units === 1 && tens !== 11) return `${value}st`;
  if (units === 2 && tens !== 12) return `${value}nd`;
  if (units === 3 && tens !== 13) return `${value}rd`;

  return `${value}th`;
}

export function CursedArchive() {
  const { data, isPresentDay } = useSnapshot();

  return (
    <>
      <section
        id="section-table"
        aria-labelledby="table-title"
        className={SECTION_CLASS}
      >
        <span
          aria-hidden="true"
          className="type-display pointer-events-none absolute right-[-2%] bottom-[4%] z-0 text-[min(28vw,24rem)] leading-[0.75] tracking-[-0.06em] text-[var(--watermark)] select-none"
        >
          1974
        </span>

        <header className="relative z-[1] mb-10 max-w-3xl sm:mb-14">
          <p className="type-eyebrow">04 // The drop zone</p>
          <h2
            id="table-title"
            className="type-section mt-3 text-ink [text-wrap:balance]"
          >
            Six Places. No Hiding.
          </h2>
          <p className="mt-5 max-w-[58ch] text-base leading-relaxed text-ink-secondary sm:text-lg">
            {isPresentDay
              ? archiveSummary(status)
              : `Matchday ${status.previousGameweek} standings · the bottom six. United's full record sits inside the club cell so the table survives every screen.`}
          </p>
        </header>

        <div className="relative z-[1]">
          <DropZoneTable />

          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            <article className="bento-card p-6 sm:p-8">
              <p className="type-eyebrow">The 1974 precedent</p>
              <p className="mt-4 type-stat text-5xl text-alarm sm:text-6xl">
                21st
              </p>
              <p className="mt-4 text-sm leading-relaxed text-ink-secondary">
                In 1973–74 United finished 21st of 22 and were relegated with 32
                points from 42 matches. The club has not fallen out of the top
                flight since.
              </p>
            </article>

            <article className="bento-card p-6 sm:p-8">
              <p className="type-eyebrow">
                2026–27 · Matchday {data.played}
              </p>
              <p className="mt-4 type-stat text-5xl text-ink sm:text-6xl">
                {ordinal(data.position)}
              </p>
              <p className="mt-4 text-sm leading-relaxed text-ink-secondary">
                {data.points} points from {data.played} matches. The archive
                measures this season against the last relegation, not against
                comfort.
              </p>
            </article>
          </div>
        </div>
      </section>

      <section
        id="section-flopindex"
        aria-labelledby="flopindex-title"
        className={SECTION_CLASS}
      >
        <header className="relative z-[1] mb-10 max-w-3xl sm:mb-14">
          <p className="type-eyebrow">05 // Squad flop index</p>
          <h2
            id="flopindex-title"
            className="type-section mt-3 text-ink [text-wrap:balance]"
          >
            Accountability Gets Personal
          </h2>
          <p className="mt-5 max-w-[58ch] text-base leading-relaxed text-ink-secondary sm:text-lg">
            The players whose 2026/27 output has defined the collapse. Every
            figure — appearances, minutes, goals, assists and cards —
            comes from the official Premier League player statistics feed.
          </p>
        </header>

        <div className="relative z-[1]">
          <SquadFlopIndex />

          <AbsurdityIndex />

          <div className="mt-10 border-t border-hairline pt-8">
            <p className="type-eyebrow">Historical lows</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <article className="bento-card p-5 sm:p-6">
                <p className="type-stat text-4xl text-alarm tabular-nums">
                  {data.currentPpg.toFixed(2)}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                  Current points per game after {data.played} matches.
                </p>
              </article>

              <article className="bento-card p-5 sm:p-6">
                <p className="type-stat text-4xl text-ink tabular-nums">
                  {HISTORIC_PPG.toFixed(2)}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                  1973–74 relegation season: 32 points from 42 matches.
                </p>
              </article>

              <article className="bento-card p-5 sm:p-6">
                <p className="type-stat text-4xl text-ink tabular-nums">
                  {data.points}
                </p>
                <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
                  Points on the board at {ordinal(data.position)} with the
                  archive still open.
                </p>
              </article>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
