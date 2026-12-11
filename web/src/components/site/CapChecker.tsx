"use client";
import { useState } from "react";
import { bps, usd } from "@/lib/format";
import { useShared } from "@/lib/live";

const SIZES = [["$1K", "usdc1k", "1_000e6"], ["$10K", "usdc10k", "10_000e6"], ["$100K", "usdc100k", "100_000e6"]] as const;

/** Edit the ceiling in the call on the left; the right side shows what the contract would do with it. */
export function CapChecker() {
  const { rows } = useShared();
  const [symbol, setSymbol] = useState("NVDAc");
  const [cap, setCap] = useState(50);
  const row = rows.find((r) => r.symbol === symbol) ?? rows[0];

  return (
    <div className="split">
      <div className="split-in">
        <code className="code-call">
          <span>router.swapUsdcForShares(</span>
          <label className="arg">
            <span className="sr">Market</span>
            <select value={row.symbol} onChange={(e) => setSymbol(e.target.value)}>
              {rows.map((r) => <option key={r.symbol}>{r.symbol}</option>)}
            </select>,
          </label>
          <span className="arg">usdcIn,</span>
          <span className="arg">maxBasisBps = <output className="amber">{cap}</output>,</span>
          <span className="arg">minShares</span>
          <span>);</span>
        </code>
        <label className="slider">
          <span>Move your ceiling against NAV</span>
          <input type="range" min={-150} max={150} step={5} value={cap} onChange={(e) => setCap(Number(e.target.value))} />
        </label>
        <h2>Your ceiling,</h2>
      </div>
      <div className="split-out" data-ui>
        <p className="num limit">Limit per {row.symbol} token <b>{usd(row.frozen * (1 + cap / 10_000))}</b></p>
        <ul className="verdicts num">
          {SIZES.map(([label, key]) => {
            const quoted = row.quotes[key];
            const passes = quoted !== null && quoted * 100 <= cap;
            return (
              <li key={key}>
                <span>Buy {label}</span>
                <span className="muted">{quoted === null ? "no quote" : bps(quoted)}</span>
                <b className={passes ? "up" : "down"}>{passes ? "Fills" : "Reverts"}</b>
              </li>
            );
          })}
        </ul>
        <h2>enforced onchain.</h2>
      </div>
    </div>
  );
}
