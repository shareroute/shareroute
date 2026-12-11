"use client";
import Link from "next/link";
import { useState } from "react";
import { bps, int, multiplier, usd } from "@/lib/format";
import { useShared } from "@/lib/live";
import { BasisRuler } from "../BasisRuler";
import { QuoteBox } from "./QuoteBox";

export function HeroInstrument({ symbols }: { symbols: string[] }) {
  const live = useShared();
  const [symbol, setSymbol] = useState(symbols[0]);
  const row = live.rows.find((r) => r.symbol === symbol)!;

  return (
    <div className="instrument" data-ui>
      <div className="inst-tabs" role="group" aria-label="Market">
        {symbols.map((s) => <button type="button" key={s} aria-pressed={s === symbol} onClick={() => setSymbol(s)}>{s}</button>)}
      </div>

      <div className="inst-head">
        <div>
          <span className="inst-basis num">{row.discountPct === null ? "n/a" : bps(row.discountPct)}</span>
          <span className="inst-cap">pool price against Chainlink NAV</span>
        </div>
        <dl className="num">
          <div><dt>Chainlink NAV</dt><dd className="ice">{usd(row.frozen)}</dd></div>
          <div><dt>Pool price</dt><dd>{row.pool ? usd(row.pool.price) : "n/a"}</dd></div>
          <div><dt>Shares per token</dt><dd>{multiplier(row.multiplier)}</dd></div>
        </dl>
      </div>

      <BasisRuler row={row} />

      <div className="inst-quote">
        <QuoteBox key={symbol} row={row}>
          {(_, unit, amount) => (
            <Link className="btn block primary" href={`/trade/${symbol}?mode=swap&unit=${unit}&amount=${amount}&cap=0.5`}>Take this to the terminal</Link>
          )}
        </QuoteBox>
      </div>

      <p className="inst-foot">{live.stale ? "Showing the last good read" : "Live from Base"}, every figure at block <span className="num">{int(live.block)}</span></p>
    </div>
  );
}
