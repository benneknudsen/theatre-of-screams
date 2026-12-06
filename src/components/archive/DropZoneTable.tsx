"use client";

import { Fragment } from "react";
import { useSnapshot } from "@/context/SnapshotContext";
import type { SnapshotMode } from "@/types/snapshot";

interface StandingRow {
  pos: string;
  club: string;
  gp: string;
  gd: string;
  pts: string;
  record?: string;
  destination?: string;
}

interface TableSnapshot {
  caption: string;
  rows: StandingRow[];
  relegationAfterPos: string;
}

const TABLE_SNAPSHOTS: Record<SnapshotMode, TableSnapshot> = {
  pre_match: {
    caption: "Matchday 13 standings · the bottom six",
    relegationAfterPos: "17",
    rows: [
      { pos: "15", club: "Nottingham Forest", gp: "13", gd: "−5", pts: "13" },
      { pos: "16", club: "Fulham", gp: "13", gd: "−3", pts: "12" },
      { pos: "17", club: "Ipswich Town", gp: "14", gd: "−10", pts: "12" },
      { pos: "18", club: "Sunderland", gp: "13", gd: "−12", pts: "9" },
      {
        pos: "19",
        club: "Manchester United",
        gp: "13",
        gd: "−14",
        pts: "8",
        record: "1 W · 5 D · 7 L · 15 GF · 29 GA",
        destination: "Relegation zone · 4 points from safety",
      },
      { pos: "20", club: "Crystal Palace", gp: "14", gd: "−17", pts: "8" },
    ],
  },
  post_coventry: {
    caption: "Matchday 14 standings · the bottom six",
    relegationAfterPos: "17",
    rows: [
      { pos: "15", club: "Nottingham Forest", gp: "14", gd: "−5", pts: "14" },
      { pos: "16", club: "Fulham", gp: "14", gd: "−3", pts: "13" },
      { pos: "17", club: "Ipswich Town", gp: "14", gd: "−10", pts: "12" },
      { pos: "18", club: "Sunderland", gp: "14", gd: "−11", pts: "12" },
      {
        pos: "19",
        club: "Manchester United",
        gp: "14",
        gd: "−12",
        pts: "11",
        record: "2 W · 5 D · 7 L · 18 GF · 30 GA",
        destination: "Relegation zone · 1 point from safety",
      },
      { pos: "20", club: "Crystal Palace", gp: "14", gd: "−17", pts: "8" },
    ],
  },
};

export function DropZoneTable() {
  const { mode } = useSnapshot();
  const table = TABLE_SNAPSHOTS[mode];

  return (
    <figure className="bento-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="league-table w-full sm:min-w-[560px]">
          <caption>{table.caption}</caption>
          <colgroup>
            <col style={{ width: "8%" }} />
            <col style={{ width: "52%" }} />
            <col style={{ width: "10%" }} />
            <col style={{ width: "12%" }} />
            <col style={{ width: "18%" }} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Pos</th>
              <th scope="col">Club</th>
              <th scope="col">GP</th>
              <th scope="col">GD</th>
              <th scope="col">Pts</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => {
              const isUnited = row.club === "Manchester United";

              return (
                <Fragment key={row.club}>
                  <tr className={isUnited ? "united-row" : undefined}>
                    <td className="position-number">{row.pos}</td>
                    <th scope="row">
                      <span className="club-name">{row.club}</span>
                      {row.record ? (
                        <span className="club-record">{row.record}</span>
                      ) : null}
                      {row.destination ? (
                        <span className="destination">{row.destination}</span>
                      ) : null}
                    </th>
                    <td>{row.gp}</td>
                    <td className="goal-difference">{row.gd}</td>
                    <td className="points-number">{row.pts}</td>
                  </tr>
                  {row.pos === table.relegationAfterPos ? (
                    <tr className="relegation-rule">
                      <td colSpan={5}>Relegation line ↓</td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
