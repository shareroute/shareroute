"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CaretDown, CaretUp, MagnifyingGlass } from "@phosphor-icons/react";
import { bps, compactUsd, int, multiplier, usd } from "@/lib/format";
import { useLive } from "@/lib/live";
import type { Desk, Row } from "@/lib/types";
import { Ticker } from "../Ticker";

const COLS: [key: string, label: string, value: (r: Row) => number | string][] = [
  ["symbol", "Market", (r) => r.symbol],
  ["nav", "Chainlink NAV", (r) => r.frozen],
  ["pool", "Pool price", (r) => r.pool?.price ?? 0],
  ["basis", "Basis", (r) => r.discountPct ?? 0],
  ["quote", "$10K buy", (r) => r.quotes.usdc10k ?? 0],
  ["depth", "Pool depth", (r) => r.pool?.liquidityUsd ?? 0],
  ["mult", "Multiplier", (r) => r.multiplier],
  ["aave", "Aave collateral", (r) => r.aave?.suppliedUsd ?? 0],
];

export function MarketsView({ desk, q: initialQ, sort: initialSort, dir: initialDir }: { desk: Desk; q: string; sort: string; dir: string }) {
  const { rows, block } = useLive(desk.rows, desk.block);
  const [q, setQ] = useState(initialQ);
  const [sort, setSort] = useState(COLS.some(([k]) => k === initialSort) ? initialSort : "depth");
  const [asc, setAsc] = useState(initialDir === "asc");
  const router = useRouter();

  const url = (next: { q?: string; sort?: string; asc?: boolean }) => {
    const p = new URLSearchParams({ sort: next.sort ?? sort, dir: (next.asc ?? asc) ? "asc" : "desc" });
    if (next.q ?? q) p.set("q", next.q ?? q);
    window.history.replaceState(null, "", `/markets?${p}`);
  };
  const value = COLS.find(([k]) => k === sort)![2];
  const shown = rows
    .filter((r) => r.symbol.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => {
      const x = value(a), y = value(b);
      const c = typeof x === "string" ? x.localeCompare(y as string) : x - (y as number);
      return asc ? c : -c;
    });

  return (
    <>
      <dl className="summary num">
        <div><dt>Deepest-pool liquidity</dt><dd>{compactUsd(rows.reduce((a, r) => a + (r.pool?.liquidityUsd ?? 0), 0))}</dd></div>
        <div><dt>Aerodrome pools tracked</dt><dd>{int(rows.reduce((a, r) => a + r.poolCount, 0))}</dd></div>
        <div><dt>Aave V4 stock collateral</dt><dd>{compactUsd(desk.aaveSummary.totalCollateralUsd)}</dd></div>
        <div><dt>Aave V4 borrowers</dt><dd>{int(desk.aaveSummary.borrowers)}</dd></div>
        <div><dt>Multiplier other than 1</dt><dd>{rows.filter((r) => r.multiplier !== 1).length} of {rows.length}</dd></div>
      </dl>

      <section className="panel">
        <header className="panel-head">
          <h1>Markets</h1>
          <span className="num asof">Every figure at block {int(block)}</span>
          <label className="search">
            <MagnifyingGlass aria-hidden size={16} />
            <span className="sr">Search markets</span>
            <input type="search" placeholder="Search ticker" value={q} onChange={(e) => { setQ(e.target.value); url({ q: e.target.value }); }} />
          </label>
        </header>
        {shown.length === 0 ? (
          <div className="empty"><strong>No market matches "{q}"</strong><p>Search by ticker, for example NVDAc.</p><button type="button" className="btn sm" onClick={() => { setQ(""); url({ q: "" }); }}>Clear search</button></div>
        ) : (
          <table className="grid-table markets">
            <thead>
              <tr>
                {COLS.map(([key, label]) => (
                  <th key={key} aria-sort={sort === key ? (asc ? "ascending" : "descending") : "none"}>
                    <button type="button" onClick={() => {
                      const nextAsc = sort === key ? !asc : key === "symbol";
                      setSort(key); setAsc(nextAsc); url({ sort: key, asc: nextAsc });
                    }}>
                      {label}
                      {sort === key && (asc ? <CaretUp aria-hidden size={11} weight="bold" /> : <CaretDown aria-hidden size={11} weight="bold" />)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.symbol} className="row-link" onClick={() => router.push(`/markets/${r.symbol}`)}>
                  <td data-label="Market">
                    <Link href={`/markets/${r.symbol}`} className="market-id" onClick={(e) => e.stopPropagation()}>
                      <Ticker symbol={r.symbol} />
                      <span><b>{r.symbol}</b><small>{r.poolCount} {r.poolCount === 1 ? "pool" : "pools"}</small></span>
                    </Link>
                  </td>
                  <td data-label="Chainlink NAV" className="num ice">{usd(r.frozen)}</td>
                  <td data-label="Pool price" className="num">{r.pool ? usd(r.pool.price) : "no pool"}</td>
                  <td data-label="Basis" className="num amber">{r.discountPct === null ? "n/a" : bps(r.discountPct)}</td>
                  <td data-label="$10K buy" className="num">{r.quotes.usdc10k === null ? "n/a" : bps(r.quotes.usdc10k)}</td>
                  <td data-label="Pool depth" className="num">{r.pool ? compactUsd(r.pool.liquidityUsd) : "n/a"}</td>
                  <td data-label="Multiplier" className="num">{multiplier(r.multiplier)}</td>
                  <td data-label="Aave collateral" className="num">{r.aave ? compactUsd(r.aave.suppliedUsd) : <span className="muted">Not listed</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
