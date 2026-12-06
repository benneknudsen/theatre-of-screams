export type SnapshotMode = "pre_match" | "post_coventry";

export type TrendDirection = "up" | "down" | "flat";

export interface TrendIndicator {
  direction: TrendDirection;
  value: string;
  label: string;
}

export interface SnapshotMetric {
  id: string;
  label: string;
  value: string;
  trend?: TrendIndicator;
}

export interface SnapshotContent {
  mode: SnapshotMode;
  announcement: string;
  headerStatus: string;
  heroLead: string;
  metrics: SnapshotMetric[];
}

export interface MatchWin {
  date: string;
  opponent: string;
  score: string;
  margin: number;
  venue: string;
}

export interface SnapshotData {
  mode: SnapshotMode;
  source: "live" | "snapshot";
  position: number;
  played: number;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  survivalTarget: number;
  remainingFixtures: number;
  pointsNeeded: number;
  currentPpg: number;
  requiredPpg: number;
  ppgGap: number;
  daysSinceLastWin: number;
  droughtBroken: boolean;
  lastWinMargin: number;
  lastWin: MatchWin | null;
  referenceDate: string;
  lastResult: string;
}

export interface SnapshotContextValue {
  mode: SnapshotMode;
  snapshot: SnapshotContent;
  data: SnapshotData;
  isPresentDay: boolean;
  setMode: (mode: SnapshotMode) => void;
  toggleMode: () => void;
}
