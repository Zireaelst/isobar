import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "isobar — markets that settle on the real world";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const mark = await readFile(join(process.cwd(), "app/icon.svg"));
  const markSrc = `data:image/svg+xml;base64,${mark.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#050607",
          color: "#ECEEF0",
          padding: 72,
          fontFamily: "monospace",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={markSrc} width={96} height={96} alt="" />
          <span style={{ fontSize: 64, letterSpacing: 2 }}>isobar</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <span style={{ fontSize: 68, lineHeight: 1.05 }}>Markets that settle</span>
          <span style={{ fontSize: 68, lineHeight: 1.05, color: "#9AA3AB" }}>on the real world.</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: "#5C656D" }}>
          <span>QUORUM OF STAKED SENSORS + PEOPLE / SOLANA DEVNET</span>
          <span style={{ color: "#8FB8FF" }}>MEDIAN · SLASH · SETTLE</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
