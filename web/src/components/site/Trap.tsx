"use client";
import { usd } from "@/lib/format";
import { useShared } from "@/lib/live";

const COUNT = 10;

/** The multiplier trap on the market where it bites hardest: a token count is not a share count. */
export function Trap() {
  const { rows } = useShared();
  const row = rows.reduce((a, b) => (b.multiplier > a.multiplier ? b : a));
  const ticker = row.symbol.replace(/c$/, "");
  const shares = COUNT * row.multiplier;
  return (
    <div className="trap">
      <p className="trap-eq">{COUNT} {row.symbol} is <b>{Number(shares.toFixed(4))} shares</b></p>
      <p>
        That is {usd(COUNT * row.frozen, 0)} of stock. Ten {ticker} shares are {usd(COUNT * row.shareNav, 0)}.
        Ask for shares and ShareRoute buys {Number((COUNT / row.multiplier).toFixed(4))} tokens.
      </p>
    </div>
  );
}
