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
import { ordinal, status } from "@/lib/status";
import type {
  SnapshotContent,
  SnapshotContextValue,
  SnapshotMode,
} from "@/types/snapshot";

const SNAPSHOT_DATA = buildSnapshotData();

/** Facts about the season as it stands, straight from the generated status. */
const SAFETY = status.pointsFromSafety;
const SAFETY_LABEL = SAFETY === 1 ? "one point" : `${SAFETY} points`;

function leadFor(match = status.lastMatch) {
  if (!match?.score || match.goalsFor == null || match.goalsAgainst == null) {
    return `United sit ${ordinal(status.position)} with ${status.points} points after ${status.played} matches.`;
  }

  const scoreline = match.score.replace("-", "–");
  const outcome =
    match.goalsFor > match.goalsAgainst
      ? "win"
      : match.goalsFor === match.goalsAgainst
        ? "draw"
        : "defeat";
  const preposition = match.atHome ? "over" : "at";

  return `A ${scoreline} ${outcome} ${preposition} ${match.opponent} leaves United on ${status.points} points — ${ordinal(status.position)}, ${SAFETY_LABEL} from safety.`;
}

const SNAPSHOT_CONTENT: Record<SnapshotMode, SnapshotContent> = {
  pre_match: {
    mode: "pre_match",
    announcement: `Matchday ${status.previousGameweek} pre-match crisis baseline displayed.`,
    headerStatus: `Matchday ${status.previousGameweek} · ${preMatchSimulation.pointsAtCutoff} points · ${ordinal(preMatchSimulation.positionAtCutoff)} place`,
    heroLead: `${status.previousGameweek} matches have turned an era of restoration into a survival document.`,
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
    announcement: `Present-day scenario displayed. Manchester United are ${ordinal(status.position)} with ${status.points} points after matchday ${status.gameweek}.`,
    headerStatus: `Present Day · ${status.points} points · ${ordinal(status.position)} place`,
    heroLead: leadFor(),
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
        value: ordinal(status.position),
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
