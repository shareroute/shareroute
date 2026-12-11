"use client";
import { useEffect, useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { useAccount, usePublicClient, useReadContract, useSwitchChain, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { base } from "wagmi/chains";
import { HOOK_GAS_HEADROOM, SHAREROUTE_ADDRESS, USDC, erc20Abi, shareRouteAbi } from "@/lib/abi";
import { DATA_SUFFIX } from "@/lib/wagmi";
import { etStamp, pct, usd } from "@/lib/format";
import type { Desk } from "@/lib/types";
import { Connect } from "./Connect";

export const BASIS_CAPS = [-2, -1, 0, 0.5]; // in percent (-200 bps, -100 bps, 0 bps, +50 bps)

export function BidForm({ desk, symbol, onSymbol, discount, onDiscount, onPlaced }: {
  desk: Desk; symbol: string; onSymbol: (s: string) => void; discount: number; onDiscount: (d: number) => void; onPlaced: () => void;
}) {
  const row = desk.rows.find((r) => r.symbol === symbol)!;
  const { address, isConnected, chainId } = useAccount();
  const { switchChain } = useSwitchChain();
  const [mode, setMode] = useState<"swap" | "order">("swap");
  const [unitMode, setUnitMode] = useState<"usdc" | "shares">("shares");
  const [amount, setAmount] = useState("10");
  const [tip, setTip] = useState("10");
  const [silence, setSilence] = useState("0");

  // the 0.5 step is a +50 bps ceiling for an instant swap; every other step bids that far under NAV
  const maxBasisBps = mode === "swap" && discount === 0.5 ? 50 : Math.round(-discount * 100);
  const limitTokenPrice = row.frozen * (1 + maxBasisBps / 10_000);
  const limitSharePrice = limitTokenPrice / row.multiplier;

  const parsedNum = Number(amount || "0");
  const usdcFloat = unitMode === "usdc" ? parsedNum : parsedNum * limitSharePrice;
  const sharesFloat = unitMode === "shares" ? parsedNum : (limitSharePrice > 0 ? parsedNum / limitSharePrice : 0);
  const tokensFloat = row.multiplier > 0 ? sharesFloat / row.multiplier : sharesFloat;

  let units: bigint | null = null;
  try {
    const u = parseUnits(usdcFloat > 0 ? usdcFloat.toFixed(6) : "0", 6);
    units = u > 0n ? u : null;
  } catch {
    units = null;
  }

  let minSharesWad = 0n;
  try {
    minSharesWad = parseUnits(sharesFloat > 0 ? (sharesFloat * 0.995).toFixed(12) : "0", 18);
  } catch {
    minSharesWad = 0n;
  }

  const { data: allowance, refetch: refetchAllowance } = useReadContract({
    address: USDC, abi: erc20Abi, functionName: "allowance", args: address && SHAREROUTE_ADDRESS ? [address, SHAREROUTE_ADDRESS] : undefined,
    query: { enabled: !!address && !!SHAREROUTE_ADDRESS },
  });
  const { data: balance, refetch: refetchBalance } = useReadContract({
    address: USDC, abi: erc20Abi, functionName: "balanceOf", args: address ? [address] : undefined, query: { enabled: !!address },
  });

  const { data: market } = useReadContract({
    address: SHAREROUTE_ADDRESS, abi: shareRouteAbi, functionName: "markets", args: [row.token as `0x${string}`],
    query: { enabled: !!SHAREROUTE_ADDRESS },
  });

  const approve = useWriteContract();
  const exec = useWriteContract();
  const approveRx = useWaitForTransactionReceipt({ hash: approve.data });
  const execRx = useWaitForTransactionReceipt({ hash: exec.data });
  useEffect(() => { if (approveRx.isSuccess) refetchAllowance(); }, [approveRx.isSuccess, refetchAllowance]);
  useEffect(() => {
    if (!execRx.isSuccess) return;
    refetchAllowance(); // the swap or order spent the exact approval
    refetchBalance();
    onPlaced();
  }, [execRx.isSuccess, refetchAllowance, refetchBalance, onPlaced]);

  const usdc = units ? Number(formatUnits(units, 6)) : 0;
  const expiry = desk.market.reopenAt ?? (Date.now() + 7 * 86400_000);
  const needsApproval = units !== null && (allowance ?? 0n) < units;
  const busy = approve.isPending || exec.isPending || approveRx.isLoading || execRx.isLoading;

  const client = usePublicClient();
  async function submit() {
    if (!SHAREROUTE_ADDRESS || !units || !address) return;
    if (mode === "swap") {
      const swap = {
        address: SHAREROUTE_ADDRESS,
        abi: shareRouteAbi,
        functionName: "swapUsdcForShares",
        args: [row.token as `0x${string}`, units, maxBasisBps, minSharesWad],
        dataSuffix: DATA_SUFFIX,
      } as const;
      // a failed estimate is a swap that would revert: let the write below surface the reason
      const gas = await client?.estimateContractGas({ ...swap, account: address }).then((g) => g + HOOK_GAS_HEADROOM, () => undefined);
      exec.writeContract({ ...swap, gas, chainId: base.id });
    } else {
      exec.writeContract({
        address: SHAREROUTE_ADDRESS,
        abi: shareRouteAbi,
        functionName: "createOrder",
        args: [
          row.token as `0x${string}`,
          units,
          maxBasisBps,
          Math.round(Number(tip) || 0),
          Math.floor(expiry / 1000),
          Math.round((Number(silence) || 0) * 3600),
        ],
        dataSuffix: DATA_SUFFIX,
        chainId: base.id,
      });
    }
  }

  function approveUsdc() {
    if (!SHAREROUTE_ADDRESS || !units) return;
    approve.writeContract({ address: USDC, abi: erc20Abi, functionName: "approve", args: [SHAREROUTE_ADDRESS, units], dataSuffix: DATA_SUFFIX, chainId: base.id });
  }

  let action: React.ReactNode;
  if (!SHAREROUTE_ADDRESS) action = <button className="btn block" disabled>Execution opens with the mainnet launch</button>;
  else if (market && !market[2]) action = <button className="btn block" disabled>No routed market for {symbol}</button>;
  else if (!isConnected) action = <div style={{ display: "grid" }}><Connect /></div>;
  else if (chainId !== base.id) action = <button className="btn block primary" onClick={() => switchChain({ chainId: base.id })}>Switch to Base</button>;
  else if (!units) action = <button className="btn block" disabled>Enter an amount</button>;
  else if (balance !== undefined && balance < units) action = <button className="btn block" disabled>Insufficient USDC balance</button>;
  else if (needsApproval) action = <button className="btn block primary" disabled={busy} onClick={approveUsdc}>{approve.isPending ? "Confirm in wallet" : approveRx.isLoading ? "Approving" : `Approve ${usd(usdc)} USDC`}</button>;
  else action = (
    <button className="btn block primary" disabled={busy} onClick={submit}>
      {exec.isPending ? "Confirm in wallet" : execRx.isLoading ? "Submitting on Base" : mode === "swap" ? `Swap for ${sharesFloat.toFixed(3)} ${symbol.replace(/c$/, "")} shares` : `Place 24/7 NAV basis order`}
    </button>
  );

  const err = approve.error || exec.error;
  const tx = exec.data ?? approve.data;

  return (
    <aside className="panel" aria-label="Execute ShareRoute order">
      <div className="seg two-seg" role="group" aria-label="Execution mode" style={{ marginBottom: "14px" }}>
        <button aria-pressed={mode === "swap"} onClick={() => setMode("swap")}>Instant 24/7 Swap</button>
        <button aria-pressed={mode === "order"} onClick={() => setMode("order")}>Standing Basis Order</button>
      </div>

      <h2>{mode === "swap" ? "Share-Exact Swap" : "24/7 NAV Basis Order"}</h2>
      <p className="hint">
        {mode === "swap"
          ? "Executes immediately on the deepest Aerodrome Slipstream pool with a hard Chainlink NAV basis cap and corporate-action share conversion."
          : "Parks USDC in your non-custodial order with minSilence=0 (active 24/7, weekday sessions and off-hours) until the pool crosses your NAV basis."}
      </p>

      <div className="field">
        <label htmlFor="stock">Instrument ({desk.rows.length} Base B20 feeds)</label>
        <select id="stock" className="input num" value={symbol} onChange={(e) => onSymbol(e.target.value)}>
          {desk.rows.map((r) => (
            <option key={r.symbol} value={r.symbol}>
              {r.symbol} · NAV {usd(r.frozen)} ({r.multiplier !== 1 ? `${r.multiplier.toFixed(4)}x sh/tok` : "1.00x sh/tok"})
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
          <label htmlFor="amt" style={{ margin: 0 }}>{unitMode === "shares" ? "Underlying shares to buy" : "USDC to spend"}</label>
          <div className="unit-toggle num">
            <button type="button" className={unitMode === "shares" ? "on" : ""} onClick={() => { setUnitMode("shares"); setAmount("10"); }}>Shares</button>
            <button type="button" className={unitMode === "usdc" ? "on" : ""} onClick={() => { setUnitMode("usdc"); setAmount("1000"); }}>USDC</button>
          </div>
        </div>
        <div className="amt">
          <input id="amt" className="input num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
          <span>{unitMode === "shares" ? `${symbol.replace(/c$/, "")} SH` : "USDC"}</span>
        </div>
      </div>

      <div className="field">
        <span className="lab">{mode === "swap" ? "Max basis vs Chainlink NAV" : "Target discount under Chainlink NAV"}</span>
        <div className="seg" role="group" aria-label="Basis limit">
          {[0.5, 1, 2, 3].map((d) => (
            <button key={d} aria-pressed={d === discount} onClick={() => onDiscount(d)}>
              {mode === "swap" && d === 0.5 ? "+0.5% cap" : `-${d}%`}
            </button>
          ))}
        </div>
      </div>

      <div className="sum num">
        <div><span>Chainlink token NAV</span><b>{usd(row.frozen)}</b></div>
        <div><span>B20 share multiplier</span><b>{row.multiplier.toFixed(row.multiplier === 1 || row.multiplier === 8 ? 2 : 6)}x sh/token</b></div>
        <div><span>Underlying share NAV</span><b>{usd(row.shareNav)} / share</b></div>
        <div><span>Your limit per token</span><b>{usd(limitTokenPrice)} ({maxBasisBps >= 0 ? `+${(maxBasisBps / 100).toFixed(2)}%` : `${(maxBasisBps / 100).toFixed(2)}%`})</b></div>
        <div><span>B20 tokens delivered</span><b>{usdc ? `${tokensFloat.toFixed(4)} ${symbol}` : "-"}</b></div>
        <div><span>Economic shares delivered</span><b>{usdc ? `${sharesFloat.toFixed(4)} ${symbol.replace(/c$/, "")}` : "-"}</b></div>
        <div><span>Estimated USDC required</span><b>{usdc ? usd(usdc) : "-"}</b></div>
        <div>
          <span>Metaquoter $1K / $10K basis</span>
          <b>
            {row.quotes.usdc1k !== null ? `${pct(row.quotes.usdc1k, 2)} / ${row.quotes.usdc10k !== null ? pct(row.quotes.usdc10k, 2) : "-"}` : "pool slot0 only"}
          </b>
        </div>
        {mode === "order" && <div><span>Order expiry</span><b>{etStamp(expiry)}</b></div>}
      </div>

      {mode === "order" && (
        <details>
          <summary>Standing order terms (24/7 by default)</summary>
          <div className="two">
            <div className="field"><label htmlFor="tip">Keeper tip (bps)</label><input id="tip" className="input num" inputMode="numeric" value={tip} onChange={(e) => setTip(e.target.value.replace(/\D/g, ""))} /></div>
            <div className="field"><label htmlFor="sil">Min feed age (0h = 24/7)</label><input id="sil" className="input num" inputMode="decimal" value={silence} onChange={(e) => setSilence(e.target.value.replace(/[^0-9.]/g, ""))} /></div>
          </div>
        </details>
      )}

      {action}
      <p className="note">
        ERC-8021 Builder Code: <span className="num">{DATA_SUFFIX ? `Active (${DATA_SUFFIX.slice(0, 14)}...)` : "Ready"}</span>
      </p>
      {err && <p className="note bad">{(err as { shortMessage?: string }).shortMessage ?? err.message}</p>}
      {tx && <p className="note">Tx <a href={`https://basescan.org/tx/${tx}`} target="_blank" rel="noreferrer" className="num">{tx.slice(0, 10)}...</a> {execRx.isSuccess ? "confirmed" : approveRx.isSuccess && !exec.data ? "approved" : "pending"}</p>}
    </aside>
  );
}
