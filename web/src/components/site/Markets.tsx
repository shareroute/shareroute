"use client";
import Link from "next/link";
import { useState } from "react";
import { bps, multiplier, usd } from "@/lib/format";
import { useShared } from "@/lib/live";
import { BasisChart } from "../BasisChart";
import { Ticker } from "../Ticker";

/** The deepest markets, ticking, beside the off-hours history of the one picked. */
export function LandingMarkets() {
  const { rows } = useShared();
  const shown = rows.filter((r) => r.history.length).slice(0, 6);
  const [symbol, setSymbol] = useState(shown[0]?.symbol);
  const row = rows.find((r) => r.symbol === symbol) ?? rows[0];

  return (
    <div className="mkts">
      <div className="mkts-list" data-ui>
        <ul>
          {shown.map((r) => (
            <li key={r.symbol}>
              <button type="button" aria-pressed={r.symbol === row.symbol} onClick={() => setSymbol(r.symbol)}>
                <Ticker symbol={r.symbol} />
                <span><b>{r.symbol}</b><small>{multiplier(r.multiplier)} shares</small></span>
                <span className="num">{r.pool ? usd(r.pool.price) : "n/a"}<small>NAV {usd(r.frozen)}</small></span>
                <b className="num amber">{r.discountPct === null ? "n/a" : bps(r.discountPct)}</b>
              </button>
            </li>
          ))}
        </ul>
        <Link href="/markets">All {rows.length} markets</Link>
      </div>
      <div className="mkts-chart" data-ui>
        <p>{row.symbol} pool against the held Chainlink NAV, nights and weekends</p>
        <BasisChart row={row} />
      </div>
    </div>
  );
}
