"use client";

import { Fragment } from "react";
import { useSnapshot } from "@/context/SnapshotContext";
import {
  dropZoneCaption,
  dropZoneRows,
  relegationAfterPos,
} from "@/lib/league-table";
import { status } from "@/lib/status";

export function DropZoneTable() {
  const { mode } = useSnapshot();
  const rows = dropZoneRows(status, mode);
  const caption = dropZoneCaption(
    mode === "current" ? status.gameweek : status.previousGameweek,
  );
  const lineAfter = relegationAfterPos(status, mode);

  return (
    <figure className="bento-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="league-table w-full sm:min-w-[560px]">
          <caption>{caption}</caption>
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
            {rows.map((row) => {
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
                  {row.pos === lineAfter ? (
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
