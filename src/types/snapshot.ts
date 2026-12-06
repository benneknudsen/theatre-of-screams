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

export interface SnapshotContextValue {
  mode: SnapshotMode;
  snapshot: SnapshotContent;
  isPresentDay: boolean;
  setMode: (mode: SnapshotMode) => void;
  toggleMode: () => void;
}
