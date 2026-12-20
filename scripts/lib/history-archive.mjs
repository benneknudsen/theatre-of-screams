// Offline extract of the same PL fixtures and standings endpoints as the generator.
// Rebuild with node scripts/archive-history.mjs after populating .cache/history-*.json.
import archive from "./history-archive.json" with { type: "json" };

export function archivedSeason(compSeasonId) {
  const { season, clubs, matches } = archive[compSeasonId];
  const names = new Map(clubs);
  return {
    season, compSeasonId,
    payload: {
      finalOrder: clubs.map(([id]) => id),
      content: matches.map(([id, millis, round, home, away, h, a]) => ({
        id, status: "C", kickoff: { millis },
        gameweek: { gameweek: round, compSeason: { id: compSeasonId, competition: { id: 1 } } },
        teams: [home, away].map((team, i) => ({
          team: { id: team, name: names.get(team) }, score: i ? a : h,
        })),
      })),
    },
  };
}

export async function finalOrderFor(id) {
  if (archive[id]) return archive[id].clubs.map(([team]) => team);
  return (await officialClubs(id)).map(([team]) => team);
}

export async function officialClubs(id) {
  const url = 'https://footballapi.pulselive.com/football/standings?compSeasons=' + id + '&comps=1';
  const response = await fetch(url, { headers: { Origin: "https://www.premierleague.com" } });
  if (!response.ok) throw new Error(url + ": " + response.status);
  const data = await response.json();
  if (data.compSeason.id !== id) throw new Error("Unexpected standings season");
  return data.tables[0].entries.sort((a,b) => a.position - b.position).map((entry,i) => {
    if (entry.position !== i+1 || entry.overall.played !== 38) throw new Error("Incomplete table");
    return [entry.team.id, entry.team.name];
  });
}
