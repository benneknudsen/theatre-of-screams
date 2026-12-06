"use client";

interface FlopProfile {
  number: string;
  name: string;
  nation: string;
  age: string;
  position: string;
  minutes: string;
  duelPct: string;
  duelsWon: string;
  duelsTotal: string;
  rating: string;
  tone: "abysmal" | "poor";
  disaster: string;
  detail: string;
  critical: boolean;
}

const FLOPS: FlopProfile[] = [
  {
    number: "02",
    name: "Diogo Dalot",
    nation: "Portugal",
    age: "27",
    position: "RB / LB",
    minutes: "1,000'",
    duelPct: "53.1%",
    duelsWon: "69",
    duelsTotal: "130",
    rating: "5.91",
    tone: "abysmal",
    disaster: "⚠️ 30 Goals Conceded in 14 Matches",
    detail: "Started in 0–4 Liverpool, 0–4 Brentford & 0–3 Bournemouth · 0 goals in 1,000'",
    critical: true,
  },
  {
    number: "05",
    name: "Harry Maguire",
    nation: "England",
    age: "33",
    position: "CB",
    minutes: "1,089'",
    duelPct: "68.6%",
    duelsWon: "72",
    duelsTotal: "105",
    rating: "5.96",
    tone: "abysmal",
    disaster: "🟨 5 Yellow Cards · Team High",
    detail: "Booked vs Everton, City, Bournemouth, Chelsea & Brentford · 30 goals conceded",
    critical: true,
  },
  {
    number: "15",
    name: "Leny Yoro",
    nation: "France",
    age: "21",
    position: "CB",
    minutes: "633'",
    duelPct: "52.1%",
    duelsWon: "37",
    duelsTotal: "71",
    rating: "5.82",
    tone: "abysmal",
    disaster: "🟥 Straight Red at Anfield (8th min)",
    detail: "Sent off 8 mins into 0–4 Liverpool humiliation · 2 errors leading directly to goal",
    critical: true,
  },
  {
    number: "06",
    name: "Lisandro Martínez",
    nation: "Argentina",
    age: "28",
    position: "CB",
    minutes: "793'",
    duelPct: "41.1%",
    duelsWon: "23",
    duelsTotal: "56",
    rating: "5.86",
    tone: "abysmal",
    disaster: "🟥 Red Card at Chelsea (63' YR)",
    detail: "Sent off at Stamford Bridge · 41.1% duel win rate · 1 error leading to goal",
    critical: true,
  },
  {
    number: "16",
    name: "Amad Diallo",
    nation: "Cote D’Ivoire",
    age: "24",
    position: "RW / AM",
    minutes: "476'",
    duelPct: "57.1%",
    duelsWon: "28",
    duelsTotal: "49",
    rating: "6.02",
    tone: "poor",
    disaster: "⏱️ 0 Goals & 0 Assists in 476 Minutes",
    detail: "0 goal contributions from 14 shots · Substituted off in 6 of his 7 starts",
    critical: false,
  },
  {
    number: "11",
    name: "Joshua Zirkzee",
    nation: "Netherlands",
    age: "25",
    position: "CF",
    minutes: "301'",
    duelPct: "35.2%",
    duelsWon: "19",
    duelsTotal: "54",
    rating: "5.98",
    tone: "poor",
    disaster: "📉 35.2% Duel Win Rate & 1 Goal in 10 Matches",
    detail: "Only 2 starts all season · Relegated to the bench with 8 substitute appearances",
    critical: false,
  },
];

const COLUMNS = [
  "Player",
  "Position",
  "Minutes",
  "Duels won",
  "Rating",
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
            <span className="cell-label">Rating</span>
            <span className={`rating-badge ${player.tone}`}>
              {player.rating}
            </span>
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
