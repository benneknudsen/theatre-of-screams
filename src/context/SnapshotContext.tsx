"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { buildSnapshotData } from "@/lib/data-transformer";
import type {
  SnapshotContent,
  SnapshotContextValue,
  SnapshotMode,
} from "@/types/snapshot";

const SNAPSHOT_DATA = buildSnapshotData();

const SNAPSHOT_CONTENT: Record<SnapshotMode, SnapshotContent> = {
  pre_match: {
    mode: "pre_match",
    announcement: "Matchday 13 pre-match crisis baseline displayed.",
    headerStatus: "Matchday 13 · 8 points · 19th place",
    heroLead:
      "Thirteen matches have turned an era of restoration into a survival document.",
    metrics: [
      {
        id: "relegation-probability",
        label: "Relegation probability",
        value: "41.3%",
      },
      {
        id: "final-position",
        label: "Likeliest final position",
        value: "18th",
      },
      {
        id: "projected-points",
        label: "Projected season total",
        value: "39.28 pts",
      },
    ],
  },
  post_coventry: {
    mode: "post_coventry",
    announcement:
      "Present-day scenario displayed. Manchester United are 17th with 11 points following the 3–1 win over Coventry City.",
    headerStatus: "Present Day · 11 points · 17th place",
    heroLead:
      "The 3–1 victory over Coventry City lifts United out of the drop zone into 17th place and breaks the 96-day win drought.",
    metrics: [
      {
        id: "relegation-probability",
        label: "Relegation probability",
        value: "24.8%",
        trend: {
          direction: "down",
          value: "-16.5%",
          label: "Relegation odds",
        },
      },
      {
        id: "final-position",
        label: "Current league position",
        value: "17th",
        trend: {
          direction: "up",
          value: "+2",
          label: "Positions",
        },
      },
      {
        id: "projected-points",
        label: "Current points",
        value: "11 pts",
      },
    ],
  },
};

const SnapshotContext = createContext<SnapshotContextValue | null>(null);

export function SnapshotProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<SnapshotMode>("post_coventry");

  const toggleMode = useCallback(() => {
    setMode((current) => (current === "post_coventry" ? "pre_match" : "post_coventry"));
  }, []);

  const value = useMemo<SnapshotContextValue>(
    () => ({
      mode,
      snapshot: SNAPSHOT_CONTENT[mode],
      data: SNAPSHOT_DATA[mode],
      isPresentDay: mode === "post_coventry",
      setMode,
      toggleMode,
    }),
    [mode, toggleMode],
  );

  return (
    <SnapshotContext.Provider value={value}>
      {children}
    </SnapshotContext.Provider>
  );
}

export function useSnapshot(): SnapshotContextValue {
  const context = useContext(SnapshotContext);

  if (!context) {
    throw new Error("useSnapshot must be used within a SnapshotProvider");
  }

  return context;
}
