"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Desk as DeskData } from "@/lib/types";
import { age, pct, short, until, usd } from "@/lib/format";
import { outcome } from "@/lib/history";
import { SHAREROUTE_ADDRESS } from "@/lib/abi";
import { BidForm } from "./BidForm";
import { Connect } from "./Connect";
import { Instrument } from "./Instrument";
import { MyBids } from "./MyBids";

const DEX: Record<string, string> = { aerodrome: "Aerodrome", aero: "Aerodrome CL", uniswap: "Uniswap" };

export function Desk({ desk }: { desk: DeskData }) {
  const [symbol, setSymbol] = useState(() => desk.rows.find((r) => r.symbol === "NVDAc")?.symbol ?? desk.rows[0].symbol);
  const [discount, setDiscount] = useState(0.5);
  const [now, setNow] = useState(desk.readAt);
  const [placed, setPlaced] = useState(0);
  const onPlaced = useCallback(() => setPlaced((n) => n + 1), []);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  const row = desk.rows.find((r) => r.symbol === symbol)!;
  const ageS = (t: number) => Math.max(0, now / 1000 - t);
  const o = useMemo(() => outcome(row.history, Math.max(1, discount) / 100), [row, discount]);
  const reopenIn = desk.market.reopenAt ? desk.market.reopenAt - now : 0;
  const totalPoolLiq = useMemo(() => desk.rows.reduce((acc, r) => acc + (r.pool?.liquidityUsd ?? 0), 0), [desk.rows]);
  const totalPools = useMemo(() => desk.rows.reduce((acc, r) => acc + r.poolCount, 0), [desk.rows]);

  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          <svg width="26" height="22" viewBox="0 0 26 22" aria-hidden="true">
            <line x1="0" x2="26" y1="4" y2="4" stroke="#a9c6ea" strokeWidth="2" />
            <line x1="0" x2="26" y1="15" y2="15" stroke="#f0b04a" strokeWidth="2" strokeDasharray="5 3" />
          </svg>
          ShareRoute
        </div>
        <span className="grow" />
        <span className={`chip ${desk.market.open ? "live" : "shut"}`}><i />US session {desk.market.open ? "open · 24/7 active" : "shut · 24/7 active"}</span>
        <span className="chip hide-s">Base · block <span className="num">{desk.block.toLocaleString("en-US")}</span></span>
        <Connect />
      </header>

      <div className="kpi-strip num" aria-label="Onchain market summary">
        <div className="kpi-cell">
          <span className="k">Deepest-pool depth ({totalPools} CL pools tracked)</span>
          <strong className="v">{usd(totalPoolLiq)}</strong>
          <small>Metaquoter {short(desk.metaquoterAddress)}</small>
        </div>
        <div className="kpi-cell">
          <span className="k">Aave V4 Stock Collateral</span>
          <strong className="v">{usd(desk.aaveSummary.totalCollateralUsd)}</strong>
          <small>{desk.aaveSummary.borrowers} borrowers · {usd(desk.aaveSummary.usdcDebtUsd)} USDC debt</small>
        </div>
        <div className="kpi-cell">
          <span className="k">Aave V4 Liquidation Timing</span>
          <strong className="v">{desk.aaveSummary.weekdayLiquidations} / {desk.aaveSummary.liquidations} weekday</strong>
          <small>Only {desk.aaveSummary.reopenLiquidations} at reopen · Spoke {short(desk.aaveSummary.spoke)}</small>
        </div>
        <div className="kpi-cell">
          <span className="k">Swap-Replay Fill Audit (-2% bid)</span>
          <strong className="v">{desk.fillsSummary.real1kFills2Pct}/{desk.fillsSummary.totalSilences} ({Math.round(desk.fillsSummary.real1kFillRate2Pct * 100)}%) &ge;$1K</strong>
          <small>vs {desk.fillsSummary.candleFills2Pct}/{desk.fillsSummary.totalSilences} ({Math.round(desk.fillsSummary.candleFillRate2Pct * 100)}%) on 1h candles</small>
        </div>
      </div>

      <div className="grid">
        <main>
          <div className="eyebrow">
            {desk.market.open ? "Live market session · Share-exact swaps and 24/7 basis orders armed" : `${desk.market.reason} · reopens in ${until(reopenIn)} · 24/7 execution live`}
          </div>
          <h1>Trade exact shares with a <em>Chainlink NAV</em> guard.</h1>
          <p className="lede">
            Coinbase B20 stock tokens apply corporate-action multipliers ({desk.rows.find((r) => r.symbol === "SNDKc")?.multiplier ?? 8}x on SNDKc, 1.0005x on NVDAc) while liquidity fragments across {totalPools} Aerodrome Slipstream pools. ShareRoute converts between B20 tokens and underlying shares, quotes executable pool depth via Aero Metaquoter, and enforces your basis cap onchain 24/7.
          </p>

          <section className="stage" aria-label={`${row.symbol} execution and basis stage`}>
            <div className="stage-head">
              <h2>{row.symbol}</h2>
              <span className="sub num">
                {row.pool
                  ? `${usd(row.pool.price)} on ${DEX[row.pool.dex] ?? row.pool.dex} (${row.poolCount} ${row.poolCount === 1 ? "pool" : "pools"}, ${usd(row.pool.liquidityUsd)} depth) · ${row.discountPct !== null ? pct(row.discountPct) : ""} vs token NAV`
                  : "no Base USDC pool"}
              </span>
            </div>
            <Instrument row={row} discount={discount} ageH={ageS(row.frozenAt) / 3600} />
            <div className="legend">
              <span><b style={{ background: "var(--ice)" }} />Chainlink token NAV ({usd(row.frozen)})</span>
              <span><b style={{ background: "var(--bid)" }} />Target basis level &amp; historical excursions</span>
              <span>&#9670; Reopen print</span>
            </div>
            <div className="stats">
              <div className="stat">
                <div className="k">Share multiplier</div>
                <div className="v num">{row.multiplier === 1 || row.multiplier === 8 ? `${row.multiplier.toFixed(2)}x` : `${row.multiplier.toFixed(4)}x`}</div>
                <div className="n">Share NAV {usd(row.shareNav)}</div>
              </div>
              <div className="stat">
                <div className="k">Aero Metaquoter $1K / $10K</div>
                <div className="v num">{row.quotes.usdc1k !== null ? pct(row.quotes.usdc1k, 2) : "-"}</div>
                <div className="n">$10K: {row.quotes.usdc10k !== null ? pct(row.quotes.usdc10k, 2) : "-"} · $100K: {row.quotes.usdc100k !== null ? pct(row.quotes.usdc100k, 2) : "-"}</div>
              </div>
              <div className="stat">
                <div className="k">Aave V4 Collateral</div>
                <div className="v num">{row.aave ? usd(row.aave.suppliedUsd) : "$0"}</div>
                <div className="n">{row.aave ? `CF ${row.aave.ltvPct.toFixed(0)}% · Liq bonus ${row.aave.liqBonusPct.toFixed(1)}%` : "Not listed on Equities Spoke"}</div>
              </div>
              <div className="stat">
                <div className="k">Real &ge;$1K fills (-2% off-hours)</div>
                <div className="v num">{row.realFills2Pct ? `${row.realFills2Pct.fills1k}/${row.realFills2Pct.silences}` : o.silences ? `${o.fills}/${o.silences}` : "-"}</div>
                <div className="n">{row.realFills2Pct ? `${usd(row.realFills2Pct.sellUsd)} real sell volume` : "Swap-level replay"}</div>
              </div>
            </div>
          </section>

          <section className="rail" aria-label="Base B20 stock tokens">
            <h3>Base B20 Stock Markets (Live RPC + Aero Metaquoter + Aave V4)</h3>
            <div className="rows">
              <div className="rh">
                <span>Ticker</span>
                <span>Token NAV / Share NAV</span>
                <span>Deepest Aero CL Pool</span>
                <span className="right">Metaquoter $10K</span>
                <span className="hide-s">Aave V4 Collateral &amp; CF</span>
              </div>
              {desk.rows.map((r) => {
                const basis10k = r.quotes.usdc10k ?? r.discountPct;
                return (
                  <button key={r.symbol} className="row" aria-pressed={r.symbol === symbol} onClick={() => setSymbol(r.symbol)}>
                    <span className="sym">
                      {r.symbol}
                      <small style={{ display: "block", color: "var(--faint)", fontWeight: 400, marginTop: "2px" }}>
                        {r.multiplier !== 1 ? `${r.multiplier.toFixed(r.multiplier === 8 ? 1 : 4)}x sh` : "1.0x sh"}
                      </small>
                    </span>
                    <span className="cell num">
                      {usd(r.frozen)}
                      <small>{usd(r.shareNav)}/sh · {age(ageS(r.frozenAt))} old</small>
                    </span>
                    <span className="cell num" title={r.pool?.address}>
                      {r.pool ? (
                        <>
                          <i className={`dot ${r.pool.source === "slot0" ? "" : "agg"}`} />
                          {usd(r.pool.price)}
                          <small>{usd(r.pool.liquidityUsd)} · {r.poolCount} {r.poolCount === 1 ? "pool" : "pools"}</small>
                        </>
                      ) : (
                        "no USDC pool"
                      )}
                    </span>
                    <span className={`num right ${basis10k !== null && basis10k <= 0 ? "under" : "over"}`}>
                      {basis10k !== null ? pct(basis10k, 2) : "-"}
                    </span>
                    <span className="cell num hide-s">
                      {r.aave ? (
                        <>
                          {usd(r.aave.suppliedUsd)}
                          <small>CF {r.aave.ltvPct.toFixed(0)}% · {r.realFills2Pct ? `${r.realFills2Pct.fills1k}/${r.realFills2Pct.silences} fills >=$1K` : "active"}</small>
                        </>
                      ) : (
                        <small>Spot only ({r.poolCount} pool{r.poolCount === 1 ? "" : "s"})</small>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <MyBids rows={desk.rows} refresh={placed} />
        </main>

        <BidForm desk={desk} symbol={symbol} onSymbol={setSymbol} discount={discount} onDiscount={setDiscount} onPlaced={onPlaced} />
      </div>

      <footer className="foot">
        <span>Base mainnet block {desk.block.toLocaleString("en-US")}</span>
        <span>Aero Metaquoter {short(desk.metaquoterAddress)} · Metarouter {short(desk.metarouterAddress)}</span>
        <span>Aave V4 Spoke {short(desk.aaveSummary.spoke)} (block {desk.aaveSummary.block.toLocaleString("en-US")})</span>
        {SHAREROUTE_ADDRESS && <a href={`https://basescan.org/address/${SHAREROUTE_ADDRESS}`} target="_blank" rel="noreferrer">ShareRoute {short(SHAREROUTE_ADDRESS)}</a>}
      </footer>
    </div>
  );
}
