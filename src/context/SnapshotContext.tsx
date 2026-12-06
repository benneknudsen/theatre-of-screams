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
import {
  formatProbability,
  meanFinishLabel,
  preMatchSimulation,
  presentDaySimulation,
  probabilityDelta,
} from "@/lib/simulation";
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
        value: formatProbability(preMatchSimulation.relegationProbability),
      },
      {
        id: "projected-finish",
        label: "Mean simulated finish",
        value: meanFinishLabel(preMatchSimulation.meanPosition),
      },
      {
        id: "projected-points",
        label: "Mean simulated total",
        value: `${preMatchSimulation.expectedPoints.toFixed(1)} pts`,
      },
    ],
  },
  post_coventry: {
    mode: "post_coventry",
    announcement:
      "Present-day scenario displayed. Manchester United are 19th with 11 points after beating Coventry City 3–1.",
    headerStatus: "Present Day · 11 points · 19th place",
    heroLead:
      "The 3–1 win over Coventry City ended a 97-day wait and lifted United to 11 points — still 19th, one point from safety.",
    metrics: [
      {
        id: "relegation-probability",
        label: "Relegation probability",
        value: formatProbability(presentDaySimulation.relegationProbability),
        trend: {
          direction: "down",
          value: `${Math.abs(Math.round(probabilityDelta))}%`,
          label: "vs. matchday 13",
        },
      },
      {
        id: "current-position",
        label: "Current league position",
        value: "19th",
      },
      {
        id: "projected-points",
        label: "Mean simulated total",
        value: `${presentDaySimulation.expectedPoints.toFixed(1)} pts`,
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
