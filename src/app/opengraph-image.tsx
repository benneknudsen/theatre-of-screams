import { ImageResponse } from "next/og";
import { MODELLED_EXPOSURE } from "@/lib/season-facts";
import { presentDaySimulation } from "@/lib/simulation";
import { status } from "@/lib/status";

const SIMULATED_PROBABILITY = `${presentDaySimulation.relegationProbability.toFixed(1)}%`;

export const alt = "The Theatre of Screams — Manchester United Crisis Archive";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#160B0F",
          color: "#FFF8ED",
          padding: "60px 70px",
          fontFamily: "sans-serif",
          border: "4px solid #DA291C",
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            right: "40px",
            bottom: "20px",
            fontSize: "260px",
            fontWeight: 900,
            color: "rgba(255, 248, 237, 0.03)",
            lineHeight: 0.8,
            letterSpacing: "-0.05em",
          }}
        >
          1974
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
            }}
          >
            <span
              style={{
                width: "12px",
                height: "12px",
                backgroundColor: "#DA291C",
                borderRadius: "50%",
              }}
            />
            <span
              style={{
                fontSize: "14px",
                letterSpacing: "0.2em",
                textTransform: "uppercase",
                color: "#C7AFB5",
                fontWeight: 700,
              }}
            >
              Forensic Crisis Dossier // Matchday {status.form.current.played}
            </span>
          </div>

          <div
            style={{
              fontSize: "68px",
              fontWeight: 900,
              letterSpacing: "-0.02em",
              textTransform: "uppercase",
              lineHeight: 1.05,
              color: "#FFF8ED",
            }}
          >
            The Theatre of Screams
          </div>

          <div
            style={{
              fontSize: "24px",
              color: "#C7AFB5",
              maxWidth: "850px",
              lineHeight: 1.4,
            }}
          >
            An autopsy of Manchester United&apos;s catastrophic campaign —
            simulated relegation odds, debt exposure and unwanted records.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            gap: "24px",
            borderTop: "1px solid rgba(255, 248, 237, 0.15)",
            paddingTop: "32px",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span
              style={{
                fontSize: "12px",
                textTransform: "uppercase",
                letterSpacing: "0.1em",
                color: "#C7AFB5",
              }}
            >
              Simulated relegation risk
            </span>
            <span
              style={{
                fontSize: "44px",
                fontWeight: 900,
                color: "#DA291C",
              }}
            >
              {SIMULATED_PROBABILITY}
            </span>
          </div>

          <div
            style={{
              width: "1px",
              backgroundColor: "rgba(255, 248, 237, 0.15)",
              margin: "0 10px",
            }}
          />

          <div style={{ display: "flex", flexDirection: "column" }}>
            <span
              style={{
                fontSize: "12px",
                textTransform: "uppercase",
                letterSpacing: "0.1em",
                color: "#C7AFB5",
              }}
            >
              Downside Financial Shock
            </span>
            <span
              style={{
                fontSize: "44px",
                fontWeight: 900,
                color: "#FFF8ED",
              }}
            >
              −{MODELLED_EXPOSURE.post_coventry}
            </span>
          </div>

          <div
            style={{
              width: "1px",
              backgroundColor: "rgba(255, 248, 237, 0.15)",
              margin: "0 10px",
            }}
          />

          <div style={{ display: "flex", flexDirection: "column" }}>
            <span
              style={{
                fontSize: "12px",
                textTransform: "uppercase",
                letterSpacing: "0.1em",
                color: "#C7AFB5",
              }}
            >
              Gross Debt Burden
            </span>
            <span
              style={{
                fontSize: "44px",
                fontWeight: 900,
                color: "#E5A93C",
              }}
            >
              £1.1B
            </span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
