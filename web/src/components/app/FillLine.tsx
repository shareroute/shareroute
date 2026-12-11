"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { bps, int, usd } from "@/lib/format";
import { fillLineBps } from "@/lib/price";
import type { Row } from "@/lib/types";
import { Ticker } from "../Ticker";

const BIDS = [0, 100, 200]; // bps under NAV
const href = (symbol: string) => `/trade/${symbol}?mode=order&unit=shares&amount=1&cap=1`;

/** Where a standing bid executes in each market at this block: the executable basis of a $1K buy, fees included. */
export function FillLine({ rows, block }: { rows: Row[]; block: number }) {
  const router = useRouter();
  const lines = rows
    .map((row) => ({ row, line: row.quotes.usdc1k === null ? null : fillLineBps(row.quotes.usdc1k) }))
    .sort((a, b) => (a.line ?? Infinity) - (b.line ?? Infinity));
  return (
    <section className="panel">
      <header className="panel-head">
        <h1>Fill line by market</h1>
        <span className="num">A $1K bid at or above the fill line executes at block {int(block)}</span>
      </header>
      <table className="grid-table fills">
        <thead>
          <tr>
            <th>Market</th><th>Pool vs NAV</th><th>Fill line</th><th>Price per token</th>
            {BIDS.map((b) => <th key={b}>{b ? `Bid \u2212${b} bps` : "Bid at NAV"}</th>)}
            <th><span className="sr">Action</span></th>
          </tr>
        </thead>
        <tbody>
          {lines.map(({ row, line }) => (
            <tr key={row.symbol} className="row-link" onClick={() => router.push(href(row.symbol))}>
              <td data-label="Market">
                <Link href={href(row.symbol)} className="market-id" onClick={(e) => e.stopPropagation()}>
                  <Ticker symbol={row.symbol} />
                  <span><b>{row.symbol}</b><small>NAV {usd(row.frozen)}</small></span>
                </Link>
              </td>
              <td data-label="Pool vs NAV" className="num">{row.discountPct === null ? "n/a" : bps(row.discountPct)}</td>
              <td data-label="Fill line" className="num amber">{line === null ? "n/a" : bps(line / 100)}</td>
              <td data-label="Price per token" className="num">{line === null ? "n/a" : usd(row.frozen * (1 + line / 10_000))}</td>
              {BIDS.map((b) => (
                <td key={b} data-label={b ? `Bid \u2212${b} bps` : "Bid at NAV"}>
                  {line === null ? "n/a"
                    : line <= -b ? <span className="badge fillable">In range</span>
                    : <span className="muted num">{int(line + b)} bps away</span>}
                </td>
              ))}
              <td className="right"><Link className="btn sm" href={href(row.symbol)} onClick={(e) => e.stopPropagation()}>Set a bid</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
