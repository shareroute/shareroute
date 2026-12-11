"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { bps, etStamp, multiplier, usd } from "@/lib/format";
import { useShared } from "@/lib/live";
import type { Row } from "@/lib/types";
import { QuoteBox } from "./QuoteBox";

function Pick({ rows, value, onChange }: { rows: Row[]; value: string; onChange: (s: string) => void }) {
  return (
    <div className="pick" role="group" aria-label="Market">
      {rows.map((r) => <button type="button" key={r.symbol} aria-pressed={r.symbol === value} onClick={() => onChange(r.symbol)}>{r.symbol}</button>)}
    </div>
  );
}

function Chips({ label, values, value, onChange, render }: { label: string; values: number[]; value: number; onChange: (v: number) => void; render: (v: number) => string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {values.map((v) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{render(v)}</button>)}
    </div>
  );
}

function Move({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <article>
      <div className="move-say"><h3>{title}</h3><p>{text}</p></div>
      <div className="move-do" data-ui>{children}</div>
    </article>
  );
}

/** Three moves, each one a live control on the market where the multiplier matters most. */
export function HowItWorks({ expiry }: { expiry: number }) {
  const { rows: all } = useShared();
  const rows = ["SNDKc", "NVDAc", "MSFTc"].flatMap((s) => all.filter((r) => r.symbol === s));
  const [a, setA] = useState("SNDKc");
  const [b, setB] = useState("NVDAc");
  const [c, setC] = useState("SNDKc");
  const [ceiling, setCeiling] = useState(50);
  const [under, setUnder] = useState(100);
  const of = (s: string) => all.find((r) => r.symbol === s) ?? all[0];
  const first = of(a), second = of(b), third = of(c);
  const bid = third.frozen * (1 - under / 10_000);

  return (
    <div className="moves">
      <Move title="Ask in shares" text="Type the shares you want. The multiplier decides how many tokens the pool must send.">
        <Pick rows={rows} value={a} onChange={setA} />
        <p className="move-fig num"><b>{multiplier(first.multiplier)}</b> shares in one {first.symbol} token</p>
        <QuoteBox key={a} row={first} />
      </Move>

      <Move title="Cap what you pay over NAV" text="Pick a ceiling. Above it the swap reverts and your USDC stays put.">
        <Pick rows={rows} value={b} onChange={setB} />
        <Chips label="Ceiling over NAV" values={[10, 25, 50, 100]} value={ceiling} onChange={setCeiling} render={(v) => `+${v} bps`} />
        <p className="move-fig num"><b>{usd(second.frozen * (1 + ceiling / 10_000))}</b> most you pay per {second.symbol} token</p>
        <QuoteBox key={b} row={second}>
          {(q) => q && (
            <p className={`verdict ${q.basis * 100 <= ceiling ? "up" : "down"}`}>
              {q.basis * 100 <= ceiling ? `Fills: ${bps(q.basis)} is inside your ceiling` : `Reverts: ${bps(q.basis)} is over your ceiling`}
            </p>
          )}
        </QuoteBox>
      </Move>

      <Move title="Or leave it standing" text="Name a price under NAV. A keeper or any wallet fills it, day or night, for the tip you set.">
        <Pick rows={rows} value={c} onChange={setC} />
        <Chips label="Bid under NAV" values={[50, 100, 200, 300]} value={under} onChange={setUnder} render={(v) => `\u2212${v} bps`} />
        <p className="move-fig num"><b>{usd(bid)}</b> fills when {third.symbol} trades here</p>
        <StandingOrder key={c} row={third} under={under} bid={bid} expiry={expiry} />
      </Move>
    </div>
  );
}

function StandingOrder({ row, under, bid, expiry }: { row: Row; under: number; bid: number; expiry: number }) {
  const [amount, setAmount] = useState("10");
  const ticker = row.symbol.replace(/c$/, "");
  const shares = Number(amount) || 0;
  const tokens = shares / row.multiplier;
  const escrow = tokens * bid * 1.001; // 10 bps tip on top of the fill
  return (
    <div className="quote-box">
      <label htmlFor="standing-amt">Bid for {ticker} shares</label>
      <div className="amt">
        <input id="standing-amt" className="num" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
        <span>SH</span>
      </div>
      <dl className="lines num">
        <div><dt>USDC held until filled</dt><dd>{usd(escrow)}</dd></div>
        <div><dt>Tokens at the limit</dt><dd>{tokens.toFixed(4)} {row.symbol}</dd></div>
        <div><dt>Pool right now</dt><dd className="amber">{row.discountPct === null ? "n/a" : bps(row.discountPct)}</dd></div>
        <div><dt>Expires</dt><dd>{etStamp(expiry)}</dd></div>
      </dl>
      <Link className="btn block" href={`/trade/${row.symbol}?mode=order&unit=shares&amount=${amount}&cap=${[1, 2, 3].includes(under / 100) ? under / 100 : 1}`}>Open this order in the terminal</Link>
    </div>
  );
}
