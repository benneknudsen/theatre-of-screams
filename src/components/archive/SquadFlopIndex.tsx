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
    number: "20",
    name: "Diogo Dalot",
    nation: "Portugal",
    age: "27",
    position: "RB / LB",
    minutes: "1,142'",
    duelPct: "36.4%",
    duelsWon: "48",
    duelsTotal: "132",
    rating: "5.88",
    tone: "abysmal",
    disaster: "⚠️ 3 Errors Leading to Goal",
    detail: "League-high · 0 successful crosses from 24 attempts",
    critical: true,
  },
  {
    number: "05",
    name: "Harry Maguire",
    nation: "England",
    age: "33",
    position: "CB",
    minutes: "980'",
    duelPct: "48.2%",
    duelsWon: "41",
    duelsTotal: "85",
    rating: "5.96",
    tone: "abysmal",
    disaster: "🟥 2 Red Cards & 1 Own Goal",
    detail: "Booked every 112 mins · 1 foul committed per 32 mins",
    critical: true,
  },
  {
    number: "25",
    name: "Manuel Ugarte",
    nation: "Uruguay",
    age: "25",
    position: "DM",
    minutes: "810'",
    duelPct: "41.2%",
    duelsWon: "35",
    duelsTotal: "85",
    rating: "5.94",
    tone: "abysmal",
    disaster: "💨 5 Yellow Cards & 2 Penalties Conceded",
    detail: "Booked in 4 consecutive starts · 3.6 fouls committed per 90",
    critical: true,
  },
  {
    number: "16",
    name: "Amad Diallo",
    nation: "Ivory Coast",
    age: "24",
    position: "RW / AM",
    minutes: "840'",
    duelPct: "29.8%",
    duelsWon: "25",
    duelsTotal: "84",
    rating: "6.04",
    tone: "poor",
    disaster: "⏱️ 382 Days Without a Goal",
    detail: "0 goals & 1 assist in 27 Premier League appearances",
    critical: false,
  },
  {
    number: "11",
    name: "Joshua Zirkzee",
    nation: "Netherlands",
    age: "25",
    position: "CF",
    minutes: "670'",
    duelPct: "31.0%",
    duelsWon: "22",
    duelsTotal: "71",
    rating: "6.10",
    tone: "poor",
    disaster: "📉 1 Goal From 4.6 xG",
    detail: "−3.6 underperformance · 0 shots on target in last 5 games",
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
