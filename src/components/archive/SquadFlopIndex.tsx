"use client";

/**
 * Every figure below comes from the official Premier League / Opta player
 * statistics endpoint for the 2026/27 season (comps=1&compSeasons=841):
 *   https://footballapi.pulselive.com/football/stats/player/{playerId}
 * Appearances, minutes, duels, goals, assists and cards are unedited.
 */
interface FlopProfile {
  number: string;
  name: string;
  nation: string;
  age: string;
  position: string;
  appearances: string;
  minutes: string;
  duelPct: string;
  duelsWon: string;
  duelsTotal: string;
  contributions: string;
  disaster: string;
  detail: string;
  critical: boolean;
}

const FLOPS: FlopProfile[] = [
  {
    number: "15",
    name: "Leny Yoro",
    nation: "France",
    age: "21",
    position: "CB",
    appearances: "11",
    minutes: "633'",
    duelPct: "52.1%",
    duelsWon: "37",
    duelsTotal: "71",
    contributions: "0 G · 0 A",
    disaster: "🟥 Straight red at Anfield (8th minute)",
    detail:
      "Dismissed eight minutes into the 0–4 defeat at Liverpool · 2 errors leading directly to a goal, the most in the squad",
    critical: true,
  },
  {
    number: "06",
    name: "Lisandro Martínez",
    nation: "Argentina",
    age: "28",
    position: "CB",
    appearances: "11",
    minutes: "793'",
    duelPct: "41.1%",
    duelsWon: "23",
    duelsTotal: "56",
    contributions: "0 G · 0 A",
    disaster: "🟥 Sent off at Chelsea (63rd minute)",
    detail:
      "Second yellow at Stamford Bridge · lowest duel success rate of any outfield regular · 1 error leading to a goal",
    critical: true,
  },
  {
    number: "05",
    name: "Harry Maguire",
    nation: "England",
    age: "33",
    position: "CB",
    appearances: "13",
    minutes: "1,089'",
    duelPct: "68.6%",
    duelsWon: "72",
    duelsTotal: "105",
    contributions: "0 G · 0 A",
    disaster: "🟨 5 yellow cards — squad high",
    detail:
      "Booked against Everton, Manchester City, Bournemouth, Chelsea and Brentford · 30 goals conceded across his 13 appearances",
    critical: true,
  },
  {
    number: "02",
    name: "Diogo Dalot",
    nation: "Portugal",
    age: "27",
    position: "RB / LB",
    appearances: "14",
    minutes: "1,000'",
    duelPct: "53.1%",
    duelsWon: "69",
    duelsTotal: "130",
    contributions: "0 G · 1 A",
    disaster: "0 goals in 1,000 minutes",
    detail:
      "Started both four-goal defeats at Liverpool and Brentford · 61 duels lost, the most of any United player",
    critical: true,
  },
  {
    number: "16",
    name: "Amad Diallo",
    nation: "Cote D’Ivoire",
    age: "24",
    position: "RW / AM",
    appearances: "7",
    minutes: "476'",
    duelPct: "57.1%",
    duelsWon: "28",
    duelsTotal: "49",
    contributions: "0 G · 0 A",
    disaster: "No goal contribution in 476 minutes",
    detail:
      "Fourteen shots without a goal · substituted in every one of his seven appearances",
    critical: false,
  },
  {
    number: "11",
    name: "Joshua Zirkzee",
    nation: "Netherlands",
    age: "25",
    position: "CF",
    appearances: "10",
    minutes: "301'",
    duelPct: "35.2%",
    duelsWon: "19",
    duelsTotal: "54",
    contributions: "1 G · 0 A",
    disaster: "35.2% duel win rate · 1 goal in 10 games",
    detail:
      "Only 301 minutes across ten appearances · eight of them from the bench",
    critical: false,
  },
];

const COLUMNS = [
  "Player",
  "Position",
  "Apps",
  "Minutes",
  "Duels won",
  "Goals · Assists",
  "Standout disaster metric",
];

export function SquadFlopIndex() {
  return (
    <div className="squad-register">
      <div className="squad-columns" aria-hidden="true">
        {COLUMNS.map((column) => (
          <span key={column}>{column}</span>
        ))}
      </div>

      {FLOPS.map((player) => (
        <div
          key={player.name}
          className={`squad-row${player.critical ? " critical-flop" : ""}`}
        >
          <div className="player-cell">
            <span className="player-badge">{player.number}</span>
            <div>
              <div className="player-name">{player.name}</div>
              <div className="player-sub">
                {player.nation} · {player.age} yrs
              </div>
            </div>
          </div>

          <div>
            <span className="cell-label">Position</span>
            <span className="pill-tag">{player.position}</span>
          </div>

          <div>
            <span className="cell-label">Apps</span>
            <span className="mono">{player.appearances}</span>
          </div>

          <div>
            <span className="cell-label">Minutes</span>
            <span className="mono">{player.minutes}</span>
          </div>

          <div>
            <span className="cell-label">Duels won</span>
            <span className="mono">{player.duelPct}</span>{" "}
            <span className="player-sub">
              ({player.duelsWon}/{player.duelsTotal})
            </span>
          </div>

          <div>
            <span className="cell-label">Goals · Assists</span>
            <span className="mono">{player.contributions}</span>
          </div>

          <div>
            <span className="cell-label">Standout disaster metric</span>
            <span className="disaster-tag">{player.disaster}</span>
            <span className="disaster-sub">{player.detail}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
