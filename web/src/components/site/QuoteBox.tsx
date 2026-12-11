"use client";
import { useId, useState, type ReactNode } from "react";
import { bps, usd } from "@/lib/format";
import { useShared } from "@/lib/live";
import { useQuote, type Quote, type Unit } from "@/lib/useQuote";
import type { Row } from "@/lib/types";

/** Type shares or USDC, see what the live pool gives. Used by the hero and each of the three moves. */
export function QuoteBox({ row, initial = "10", children }: {
  row: Row; initial?: string; children?: (q: Quote | null, unit: Unit, amount: string) => ReactNode;
}) {
  const { block } = useShared();
  const [unit, setUnit] = useState<Unit>("shares");
  const [amount, setAmount] = useState(initial);
  const { quote, loading, error } = useQuote(row, unit, amount, block);
  const ticker = row.symbol.replace(/c$/, "");
  const id = useId();

  return (
    <div className="quote-box">
      <label htmlFor={id}>{unit === "shares" ? `Buy ${ticker} shares` : `Spend USDC on ${ticker}`}</label>
      <div className="amt">
        <input id={id} className="num" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
        <span className="mini-seg" role="group" aria-label="Amount unit">
          <button type="button" aria-pressed={unit === "shares"} onClick={() => { setUnit("shares"); setAmount("10"); }}>Shares</button>
          <button type="button" aria-pressed={unit === "usdc"} onClick={() => { setUnit("usdc"); setAmount("1000"); }}>USDC</button>
        </span>
      </div>
      <dl className="lines num" aria-live="polite">
        {error ? <div><dt className="down">{error}</dt><dd /></div>
          : quote ? (
            <>
              <div><dt>{unit === "shares" ? "You pay" : "You receive"}</dt><dd>{unit === "shares" ? usd(quote.usdc) : `${quote.shares.toFixed(4)} shares`}</dd></div>
              <div><dt>Delivered as</dt><dd>{quote.tokens.toFixed(4)} {row.symbol}</dd></div>
              <div><dt>This size against NAV</dt><dd className="amber">{bps(quote.basis)}</dd></div>
            </>
          ) : <div><dt>{loading ? "Quoting the live pool" : "Type a size"}</dt><dd /></div>}
      </dl>
      {children?.(quote, unit, amount)}
    </div>
  );
}
