import { ImageResponse } from "next/og";

export const alt = "Port Flow — ETA accuracy benchmark, being rebuilt";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function PrecisionOg() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          background: "linear-gradient(135deg, #0b0f17 0%, #0f172a 100%)",
          color: "#e6edf3",
          padding: 80,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ fontSize: 30, color: "#38bdf8", fontWeight: 700 }}>Port Flow</div>
        <div style={{ marginTop: 28, fontSize: 72, fontWeight: 700 }}>ETA accuracy benchmark</div>
        <div style={{ marginTop: 20, fontSize: 34, color: "#fbbf24" }}>
          Being rebuilt: same moment, same ships
        </div>
        <div style={{ marginTop: 48, fontSize: 24, color: "#64748b" }}>portflow.uk/precision</div>
      </div>
    ),
    { ...size },
  );
}
