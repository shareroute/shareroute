"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { compactUsd } from "@/lib/format";
import { useLive } from "@/lib/live";
import type { Desk } from "@/lib/types";
import { BasisChart } from "../BasisChart";
import { BasisRuler } from "../BasisRuler";
import { Ticker } from "../Ticker";
import { InstrumentStrip } from "./InstrumentStrip";
import { Ticket, type TicketInit } from "./Ticket";
import { MyOrders } from "./MyOrders";

export function TradeView({ desk, symbol, init }: { desk: Desk; symbol: string; init: TicketInit }) {
  const live = useLive(desk.rows, desk.block);
  const row = live.rows.find((r) => r.symbol === symbol)!;
  const router = useRouter();
  const [terms, setTerms] = useState({ ...init, maxBasisBps: init.mode === "swap" && init.cap === 0.5 ? 50 : -init.cap * 100 });

  // keep the ticket in the URL so a size and a ceiling can be shared as a link
  const onTerms = useCallback((t: TicketInit & { maxBasisBps: number }) => {
    setTerms(t);
    const q = new URLSearchParams({ mode: t.mode, unit: t.unit, amount: t.amount, cap: String(t.cap) });
    window.history.replaceState(null, "", `/trade/${symbol}?${q}`);
  }, [symbol]);

  return (
    <div className="trade">
      <InstrumentStrip row={row} stale={live.stale}>
        <Ticker symbol={row.symbol} />
        <label className="switcher">
          <span className="sr">Market</span>
          <select value={symbol} onChange={(e) => router.push(`/trade/${e.target.value}`)}>
            {desk.rows.map((r) => <option key={r.symbol} value={r.symbol}>{r.symbol}</option>)}
          </select>
        </label>
        <Link className="details-link" href={`/markets/${symbol}`}>Details</Link>
      </InstrumentStrip>

      <Ticket row={row} block={live.block} market={desk.market} init={init} onTerms={onTerms} />

      <section className="panel chart-panel">
        <header className="panel-head">
          <h2>Off-hours range against NAV</h2>
          <span>{row.history.length} stretches</span>
        </header>
        <BasisChart row={row} limit={terms.maxBasisBps / 100} />
      </section>

      <section className="panel depth-panel">
        <header className="panel-head">
          <h2>Executable depth</h2>
          <span className="num">{row.pool ? `${compactUsd(row.pool.liquidityUsd)} in the pool` : ""}</span>
        </header>
        <BasisRuler row={row} limit={terms.maxBasisBps / 100} />
        <p className="note">Pool spot and a buy at each size against Chainlink NAV, all read at block <span className="num">{live.block.toLocaleString("en-US")}</span>.</p>
      </section>

      <section className="panel orders-panel">
        <header className="panel-head"><h2>My standing orders</h2><Link href="/orders">All orders</Link></header>
        <MyOrders rows={live.rows} />
      </section>
    </div>
  );
}
