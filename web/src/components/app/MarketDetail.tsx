"use client";
import Link from "next/link";
import { dayLabel, int, multiplier, pct, short, usd, compactUsd } from "@/lib/format";
import { useLive } from "@/lib/live";
import type { Desk } from "@/lib/types";
import { BasisChart } from "../BasisChart";
import { BasisRuler } from "../BasisRuler";
import { Ticker } from "../Ticker";
import { InstrumentStrip } from "./InstrumentStrip";

const explorer = (kind: "address" | "tx", v: string) => `https://basescan.org/${kind}/${v}`;

export function MarketDetail({ desk, symbol }: { desk: Desk; symbol: string }) {
  const live = useLive(desk.rows, desk.block);
  const row = live.rows.find((r) => r.symbol === symbol)!;
  const liq = row.aave?.liquidations ?? [];
  const audit = row.realFills2Pct;
  const funded = row.pools.filter((p) => p.liquidityUsd >= 1).sort((a, b) => b.liquidityUsd - a.liquidityUsd);

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb"><Link href="/markets">Markets</Link><span aria-hidden>/</span><span>{symbol}</span></nav>
      <InstrumentStrip row={row} stale={live.stale}>
        <Ticker symbol={symbol} />
        <h1>{symbol}</h1>
        <Link className="btn sm primary" href={`/trade/${symbol}`}>Trade</Link>
      </InstrumentStrip>

      <div className="detail">
        <section className="panel wide">
          <header className="panel-head"><h2>Basis history</h2><span>Off-hours stretches of the Chainlink feed</span></header>
          <BasisChart row={row} />
        </section>

        <section className="panel">
          <header className="panel-head"><h2>Executable depth</h2><span className="num">Block {int(live.block)}</span></header>
          <BasisRuler row={row} />
        </section>

        <section className="panel">
          <header className="panel-head"><h2>Aerodrome pools</h2><span>{funded.length} with USDC liquidity</span></header>
          {funded.length ? (
            <table className="grid-table">
              <thead><tr><th>Pool</th><th>Venue</th><th>Fee</th><th>Liquidity</th></tr></thead>
              <tbody>
                {funded.map((p) => (
                  <tr key={p.address}>
                    <td data-label="Pool"><a className="num" href={explorer("address", p.address)} target="_blank" rel="noreferrer">{short(p.address)}</a>{p.address.toLowerCase() === row.pool?.address.toLowerCase() && <span className="badge fillable">Routed</span>}</td>
                    <td data-label="Venue">{p.venue}</td>
                    <td data-label="Fee" className="num">{p.feeBps} bps</td>
                    <td data-label="Liquidity" className="num">{usd(p.liquidityUsd, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div className="empty"><strong>No USDC pool listed</strong><p>This market has no Aerodrome pool in the venue scan.</p></div>}
          <p className="note">Venue scan at block <span className="num">{int(desk.venueBlock)}</span></p>
        </section>

        <section className="panel">
          <header className="panel-head"><h2>Multiplier and corporate actions</h2><span className="num">{multiplier(row.multiplier)}</span></header>
          <p className="lead-line">One {symbol} token is <b className="num">{multiplier(row.multiplier)}</b> shares, so a token at <b className="num">{usd(row.frozen)}</b> prices a share at <b className="num">{usd(row.shareNav)}</b>.</p>
          {row.actions.length ? (
            <ul className="events">
              {row.actions.map((a) => (
                <li key={a.at + a.description}><span>{a.description}</span><span className="muted">{a.applied ? "Applied" : "Announced"} <span className="num">{dayLabel(a.at)}</span></span></li>
              ))}
            </ul>
          ) : <div className="empty"><strong>No recent corporate actions</strong><p>Coinbase lists none for {symbol}. The multiplier is read from the token on every swap.</p></div>}
        </section>

        <section className="panel">
          <header className="panel-head"><h2>Aave V4 collateral</h2><span>{row.aave ? "Equities Spoke" : "Spot only"}</span></header>
          {row.aave ? (
            <>
              <dl className="lines num">
                <div><dt>Supplied</dt><dd>{usd(row.aave.suppliedUsd, 0)}</dd></div>
                <div><dt>Collateral factor</dt><dd>{row.aave.ltvPct.toFixed(0)}%</dd></div>
                <div><dt>Liquidation bonus</dt><dd>{row.aave.liqBonusPct.toFixed(1)}%</dd></div>
                <div><dt>Liquidations</dt><dd>{liq.length}</dd></div>
                <div><dt>During the US session</dt><dd>{liq.filter((l) => l.sessionOpen).length}</dd></div>
              </dl>
              {liq.length > 0 && (
                <ul className="events">
                  {[...liq].sort((a, b) => b.at - a.at).slice(0, 5).map((l) => (
                    <li key={l.tx}><a className="num" href={explorer("tx", l.tx)} target="_blank" rel="noreferrer">{short(l.tx)}</a><span className="muted"><span className="num">{dayLabel(l.at)}</span>, {l.sessionOpen ? "session open" : "session closed"}</span></li>
                  ))}
                </ul>
              )}
              <p className="note">Spoke <a className="num" href={explorer("address", desk.aaveSummary.spoke)} target="_blank" rel="noreferrer">{short(desk.aaveSummary.spoke)}</a> at block <span className="num">{int(desk.aaveSummary.block)}</span></p>
            </>
          ) : <div className="empty"><strong>Not on the Aave V4 Equities Spoke</strong><p>{symbol} trades spot with {compactUsd(row.pool?.liquidityUsd ?? 0)} in its routed pool.</p></div>}
        </section>

        <section className="panel wide">
          <header className="panel-head"><h2>Fill audit</h2><span>A bid 2% under held NAV, replayed swap by swap</span></header>
          {audit && audit.silences > 0 ? (
            <dl className="summary num">
              <div><dt>Off-hours stretches</dt><dd>{audit.silences}</dd></div>
              <div><dt>Filled $1K</dt><dd>{audit.fills1k} of {audit.silences}</dd></div>
              <div><dt>Filled $10K</dt><dd>{audit.fills10k} of {audit.silences}</dd></div>
              <div><dt>Sold at or below the bid</dt><dd>{usd(audit.sellUsd, 0)}</dd></div>
            </dl>
          ) : <div className="empty"><strong>No replay for {symbol} yet</strong><p>The replay covers tokens with a pool history across off-hours stretches.</p></div>}
          <p className="note">Across all replayed markets a $1K bid filled {desk.fillsSummary.real1kFills2Pct} of {desk.fillsSummary.totalSilences} times ({pct(desk.fillsSummary.real1kFillRate2Pct * 100, 1).replace("+", "")}), against {desk.fillsSummary.candleFills2Pct} on hourly candles.</p>
        </section>
      </div>
    </>
  );
}
