import { ImageResponse } from "next/og";
import { getDesk } from "@/lib/data";

export const alt = "ShareRoute: buy exact shares on Base, capped against Chainlink NAV";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 3600;

export default async function Image() {
  const desk = await getDesk();
  const row = desk.rows.find((r) => r.symbol === "SNDKc") ?? desk.rows[0];
  const facts = [
    [`${desk.rows.filter((r) => r.multiplier !== 1).length} of ${desk.rows.length}`, "tokens are not one share"],
    [`${row.multiplier}x`, `shares per ${row.symbol}`],
    ["24/7", "NAV-capped execution"],
  ];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#0a0c11", color: "#ece9e1" }}>
        <div style={{ display: "flex", fontSize: 32 }}>ShareRoute</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 76, lineHeight: 1.05 }}>Buy exact shares.</div>
          <div style={{ display: "flex", fontSize: 76, lineHeight: 1.05 }}>Cap the premium.</div>
          <div style={{ display: "flex", height: 4, width: "100%", background: "#a9c6ea", marginTop: 40 }} />
          <div style={{ display: "flex", height: 0, width: "100%", borderTop: "4px dashed #f0b04a", marginTop: 22 }} />
        </div>
        <div style={{ display: "flex", gap: 72 }}>
          {facts.map(([v, k]) => (
            <div key={k} style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 44, color: "#f0b04a" }}>{v}</div>
              <div style={{ display: "flex", fontSize: 24, color: "#99a1b3" }}>{k}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
