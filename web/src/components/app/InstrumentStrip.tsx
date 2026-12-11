"use client";
import { useEffect, useState, type ReactNode } from "react";
import { age, bps, multiplier, usd } from "@/lib/format";
import type { Row } from "@/lib/types";

export function InstrumentStrip({ row, stale, children }: { row: Row; stale: boolean; children: ReactNode }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now() / 1000);
    const t = setInterval(() => setNow(Date.now() / 1000), 15_000);
    return () => clearInterval(t);
  }, []);
  const basis = row.discountPct;
  return (
    <section className="strip" aria-label={`${row.symbol} live figures`}>
      <div className="strip-id">{children}</div>
      <dl className="strip-stats num">
        <div><dt>Pool price</dt><dd>{row.pool ? usd(row.pool.price) : "no pool"}</dd></div>
        <div><dt>Chainlink NAV</dt><dd className="ice">{usd(row.frozen)}</dd></div>
        <div><dt>Basis</dt><dd className="amber">{basis === null ? "n/a" : bps(basis)}</dd></div>
        <div><dt>Multiplier</dt><dd>{multiplier(row.multiplier)}</dd></div>
        <div><dt>NAV per share</dt><dd>{usd(row.shareNav)}</dd></div>
        <div><dt>{stale ? "Last good read" : "NAV round age"}</dt><dd className={stale ? "down" : ""}>{now === null ? "..." : age(now - row.frozenAt)}</dd></div>
      </dl>
    </section>
  );
}
