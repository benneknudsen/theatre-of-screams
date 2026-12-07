/**
 * Footer colophon. Kept out of the page component so the wording can be
 * asserted with `node --test` without a React renderer: the site must say
 * plainly that it is unofficial and which figures are not from the feed.
 */
export const COLOPHON = {
  disclaimer:
    "Unofficial fan project — not affiliated with, sponsored by or endorsed by Manchester United FC or the Premier League.",
  sources:
    "Match, standings and player figures come from the Premier League public feed. Relegation odds and season projections come from a Monte Carlo simulation. The FY2025 accounts are the club's own audited figures, and the modelled pound exposure of relegation is derived from them. The Pochettino benchmarks are editorial points of reference, not measurements.",
  author: {
    name: "Benjamin Schou",
    portfolio: "https://benjaminschou.dk",
    repository: "https://github.com/benneknudsen/theatre-of-screams",
  },
} as const;
