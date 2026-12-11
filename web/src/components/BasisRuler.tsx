// Chainlink NAV is the fixed centre line; the pool and each executable size sit where their price puts them.
import { bps } from "@/lib/format";
import type { Row } from "@/lib/types";

export function BasisRuler({ row, limit }: { row: Row; limit?: number }) {
  const marks = [
    { key: "Pool spot", value: row.discountPct },
    { key: "Buy $1K", value: row.quotes.usdc1k },
    { key: "Buy $10K", value: row.quotes.usdc10k },
    { key: "Buy $100K", value: row.quotes.usdc100k },
  ];
  const known = [...marks.map((m) => m.value), limit].filter((v): v is number => typeof v === "number");
  const span = Math.max(0.5, ...known.map(Math.abs)) * 1.15; // percent from the centre to either edge
  const x = (v: number) => `${50 + (v / span) * 50}%`;

  return (
    <div className="ruler" role="img" aria-label={`${row.symbol} against Chainlink NAV: ${marks.map((m) => `${m.key} ${m.value === null ? "no quote" : bps(m.value)}`).join(", ")}`}>
      <div className="ruler-scale num">
        <span>{bps(-span)}</span>
        <span className="nav-label">Chainlink NAV</span>
        <span>{bps(span)}</span>
      </div>
      {marks.map((m) => (
        <div className="ruler-row" key={m.key}>
          <span className="ruler-key">{m.key}</span>
          <span className="ruler-track">
            <i className="ruler-nav" />
            {limit !== undefined && <i className="ruler-limit" style={{ left: x(limit) }} />}
            {m.value !== null && (
              <>
                <i className="ruler-bar" style={{ left: m.value < 0 ? x(m.value) : "50%", width: `${(Math.abs(m.value) / span) * 50}%` }} />
                <i className="ruler-dot" style={{ left: x(m.value) }} />
              </>
            )}
          </span>
          <b className="num">{m.value === null ? "no quote" : bps(m.value)}</b>
        </div>
      ))}
    </div>
  );
}
