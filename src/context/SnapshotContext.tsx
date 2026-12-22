"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import copy from "../../docs/design/copy.en.json";
import { buildSnapshotData } from "@/lib/data-transformer";
import { copyFacts, fillTemplate } from "@/lib/copy-facts";
import { eraLeadFor, leadFor } from "@/lib/match-notes";
import {
  formatProbability,
  meanFinishLabel,
  previousSimulation,
  currentSimulation,
  probabilityDelta,
  simulation,
} from "@/lib/simulation";
import { probabilityTrend } from "@/lib/season-facts";
import { ordinal, status } from "@/lib/status";
import type {
  SnapshotContent,
  SnapshotContextValue,
  SnapshotMode,
} from "@/types/snapshot";

const SNAPSHOT_DATA = buildSnapshotData(simulation);
const COPY_FACTS: Record<SnapshotMode, Record<string, string>> = {
  previous: copyFacts(status, simulation, "en-GB", undefined, undefined, "previous"),
  current: copyFacts(status, simulation, "en-GB", undefined, undefined, "current"),
};

const SNAPSHOT_CONTENT: Record<SnapshotMode, SnapshotContent> = {
  previous: {
    mode: "previous",
    announcement: fillTemplate(copy.snapshots.previous.announcement, COPY_FACTS.previous),
    headerStatus: fillTemplate(copy.snapshots.previous.headerStatus, COPY_FACTS.previous),
    heroLead: eraLeadFor(status.form.previous),
    metrics: [
      {
        id: "relegation-probability",
        label: "Relegation probability",
        value: formatProbability(previousSimulation.relegationProbability),
      },
      {
        id: "projected-finish",
        label: "Mean simulated finish",
        value: meanFinishLabel(previousSimulation.meanPosition),
      },
      {
        id: "projected-points",
        label: "Mean simulated total",
        value: `${previousSimulation.expectedPoints.toFixed(1)} pts`,
      },
    ],
  },
  current: {
    mode: "current",
    announcement: fillTemplate(copy.snapshots.current.announcement, COPY_FACTS.current),
    headerStatus: fillTemplate(copy.snapshots.current.headerStatus, COPY_FACTS.current),
    heroLead: leadFor(status),
    metrics: [
      {
        id: "relegation-probability",
        label: "Relegation probability",
        value: formatProbability(currentSimulation.relegationProbability),
        trend: probabilityTrend(
          probabilityDelta,
          `vs. matchday ${status.previousGameweek}`,
          currentSimulation.relegationProbability,
          previousSimulation.relegationProbability,
        ),
      },
      {
        id: "current-position",
        label: "Current league position",
        value: ordinal(status.position),
      },
      {
        id: "projected-points",
        label: "Mean simulated total",
        value: `${currentSimulation.expectedPoints.toFixed(1)} pts`,
      },
    ],
  },
};

const SnapshotContext = createContext<SnapshotContextValue | null>(null);

export function SnapshotProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<SnapshotMode>("current");

  const toggleMode = useCallback(() => {
    setMode((current) => (current === "current" ? "previous" : "current"));
  }, []);

  const value = useMemo<SnapshotContextValue>(
    () => ({
      mode,
      snapshot: SNAPSHOT_CONTENT[mode],
      data: SNAPSHOT_DATA[mode],
      isPresentDay: mode === "current",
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
