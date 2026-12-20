import { writeFileSync } from "node:fs";
import { officialClubs } from "./lib/history-archive.mjs";
import { loadHistorySeason, buildSeasonTable } from "./lib/history.mjs";
import history from "../src/data/history.json" with { type: "json" };

const archive = {};
for (const { season, compSeasonId } of history.seasons) {
  const payload = await loadHistorySeason({ cacheDir: ".cache", season, compSeasonId });
  const clubs = await officialClubs(compSeasonId);
  payload.finalOrder = clubs.map(([id]) => id);
  buildSeasonTable(payload, { season, stageGameweek: 38 });
  const matches = payload.content.map(({ id, kickoff, gameweek, teams: [home, away] }) =>
    [id, kickoff.millis, gameweek.gameweek, home.team.id, away.team.id, home.score, away.score]);
  archive[compSeasonId] = { season, clubs, matches };
}
writeFileSync("scripts/lib/history-archive.json", JSON.stringify(archive).replaceAll("],[", "],\n[") + "\n");
