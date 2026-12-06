import { ImageResponse } from "next/og";

export const size = {
  width: 32,
  height: 32,
};
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          fontSize: 18,
          background: "#DA291C",
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#FFF8ED",
          fontWeight: 900,
          borderRadius: "6px",
          fontFamily: "sans-serif",
          letterSpacing: "-0.05em",
        }}
      >
        TS
      </div>
    ),
    {
      ...size,
    }
  );
}
