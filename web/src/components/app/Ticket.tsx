"use client";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { formatUnits, parseEventLogs, parseUnits, type Address } from "viem";
import { usePublicClient, useReadContract, useSwitchChain, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { useWallet } from "@/lib/useWallet";
import { base } from "wagmi/chains";
import { HOOK_GAS_HEADROOM, SHAREROUTE_ADDRESS, USDC, erc20Abi, shareRouteAbi } from "@/lib/abi";
import { DATA_SUFFIX } from "@/lib/wagmi";
import { bps, etStamp, multiplier, pct, usd } from "@/lib/format";
import { useQuote, type Unit } from "@/lib/useQuote";
import type { Desk, Row } from "@/lib/types";
import { Connect } from "../Connect";
import { CopyButton } from "../CopyButton";
import { TxPreview, transaction, type Planned } from "./TxPreview";

export type Mode = "swap" | "order";
export const CAPS = [0.5, 1, 2, 3]; // percent; 0.5 is a +50 bps ceiling for a swap, a bid under NAV for an order

export type TicketInit = { mode: Mode; unit: Unit; amount: string; cap: number };

const toUnits = (v: number) => {
  try {
    const u = parseUnits(v > 0 ? v.toFixed(6) : "0", 6);
    return u > 0n ? u : null;
  } catch {
    return null;
  }
};

export function Ticket({ row, block, market, init, onTerms }: {
  row: Row; block: number; market: Desk["market"]; init: TicketInit; onTerms?: (t: TicketInit & { maxBasisBps: number }) => void;
}) {
  const [mode, setMode] = useState<Mode>(init.mode);
  const [unit, setUnit] = useState<Unit>(init.unit);
  const [amount, setAmount] = useState(init.amount);
  const [cap, setCap] = useState(init.cap);
  const [tip, setTip] = useState("10");
  const [silence, setSilence] = useState("0");
  const [life, setLife] = useState<"resume" | "week" | "month">("week");

  const { address, isConnected, chainId } = useWallet();
  const { switchChain } = useSwitchChain();
  const client = usePublicClient();
  const approve = useWriteContract();
  const exec = useWriteContract();
  const approveRx = useWaitForTransactionReceipt({ hash: approve.data });
  const execRx = useWaitForTransactionReceipt({ hash: exec.data });

  const maxBasisBps = mode === "swap" && cap === 0.5 ? 50 : Math.round(-cap * 100);
  const ticker = row.symbol.replace(/c$/, "");
  const limitTokenPrice = row.frozen * (1 + maxBasisBps / 10_000);
  const limitSharePrice = limitTokenPrice / row.multiplier;
  const tipBps = Math.min(50, Math.round(Number(tip) || 0));

  // A swap spends what the pool quotes right now; a standing order escrows what a fill at the limit costs, tip included.
  // once an approval is in flight the quoted size stays put
  const [quoteBlock, setQuoteBlock] = useState(block);
  useEffect(() => { if (!approve.data) setQuoteBlock(block); }, [block, approve.data]);
  const { quote, loading: quoting, error: quoteError } = useQuote(row, unit, amount, quoteBlock);
  const n = Number(amount) || 0;
  const orderSpend = unit === "usdc" ? n : n * limitSharePrice;
  const orderShares = unit === "shares" ? n : limitSharePrice > 0 ? n / limitSharePrice : 0;
  const units = mode === "swap" ? (quote?.usdcIn ?? null) : toUnits(unit === "usdc" ? orderSpend : orderSpend * (1 + tipBps / 10_000));
  const aboveCap = mode === "swap" && !!quote && quote.basis > maxBasisBps / 100;

  useEffect(() => { onTerms?.({ mode, unit, amount, cap, maxBasisBps }); }, [mode, unit, amount, cap, maxBasisBps, onTerms]);
  // a new instrument or size starts a new approve and execute cycle
  const { reset: resetApprove } = approve;
  const { reset: resetExec } = exec;
  useEffect(() => { resetApprove(); resetExec(); }, [row.symbol, mode, unit, amount, cap, resetApprove, resetExec]);

  const { data: allowance, refetch: refetchAllowance } = useReadContract({
    address: USDC, abi: erc20Abi, functionName: "allowance", args: address && SHAREROUTE_ADDRESS ? [address, SHAREROUTE_ADDRESS] : undefined,
    query: { enabled: !!address && !!SHAREROUTE_ADDRESS },
  });
  const { data: balance, refetch: refetchBalance } = useReadContract({
    address: USDC, abi: erc20Abi, functionName: "balanceOf", args: address ? [address] : undefined, query: { enabled: !!address },
  });
  const { data: onchainMarket } = useReadContract({
    address: SHAREROUTE_ADDRESS, abi: shareRouteAbi, functionName: "markets", args: [row.token as Address],
    query: { enabled: !!SHAREROUTE_ADDRESS },
  });
  useEffect(() => { if (approveRx.isSuccess) refetchAllowance(); }, [approveRx.isSuccess, refetchAllowance]);
  useEffect(() => {
    if (!execRx.isSuccess) return;
    refetchAllowance(); // the swap or order spent the approval
    refetchBalance();
  }, [execRx.isSuccess, refetchAllowance, refetchBalance]);

  const resumeAt = market.reopenAt && market.reopenAt - Date.now() > 3_600_000 ? market.reopenAt : null;
  const expiry = life === "resume" && resumeAt ? resumeAt : Date.now() + (life === "month" ? 29 : 7) * 86_400_000;
  const needsApproval = units !== null && (allowance ?? 0n) < units;
  const busy = approve.isPending || exec.isPending || approveRx.isLoading || execRx.isLoading;

  async function submit() {
    if (!SHAREROUTE_ADDRESS || !units || !address) return;
    if (mode === "swap" && quote) {
      const minSharesWad = parseUnits((quote.shares * 0.995).toFixed(12), 18);
      const swap = {
        address: SHAREROUTE_ADDRESS, abi: shareRouteAbi, functionName: "swapUsdcForShares",
        args: [row.token as Address, units, maxBasisBps, minSharesWad], dataSuffix: DATA_SUFFIX,
      } as const;
      // a failed estimate is a swap that would revert: let the write below surface the reason
      const gas = await client?.estimateContractGas({ ...swap, account: address }).then((g) => g + HOOK_GAS_HEADROOM, () => undefined);
      exec.writeContract({ ...swap, gas, chainId: base.id });
    } else if (mode === "order") {
      exec.writeContract({
        address: SHAREROUTE_ADDRESS, abi: shareRouteAbi, functionName: "createOrder",
        args: [row.token as Address, units, maxBasisBps, tipBps, Math.floor(expiry / 1000), Math.round((Number(silence) || 0) * 3600)],
        dataSuffix: DATA_SUFFIX, chainId: base.id,
      });
    }
  }

  const spendUsd = units ? Number(formatUnits(units, 6)) : 0;
  const plan: Planned | null = !units ? null
    : mode === "order"
      ? { fn: "createOrder", args: [row.token as Address, units, maxBasisBps, tipBps, Math.floor(expiry / 1000), Math.round((Number(silence) || 0) * 3600)] }
      : quote
        ? { fn: "swapUsdcForShares", args: [row.token as Address, units, maxBasisBps, parseUnits((quote.shares * 0.995).toFixed(12), 18)] }
        : null;
  let action: ReactNode;
  if (!SHAREROUTE_ADDRESS) {
    action = !isConnected ? <div className="connect-block"><Connect /></div>
      : plan ? <CopyButton text={transaction(plan)} label="Copy transaction data" />
      : <button className="btn block" disabled>Enter an amount</button>;
  } else if (onchainMarket && !onchainMarket[2]) action = <button className="btn block" disabled>No routed market for {row.symbol}</button>;
  else if (!isConnected) action = <div className="connect-block"><Connect /></div>;
  else if (chainId !== base.id) action = <button className="btn block primary" onClick={() => switchChain({ chainId: base.id })}>Switch to Base</button>;
  else if (!units) action = <button className="btn block" disabled>{quoting && n > 0 ? "Quoting" : "Enter an amount"}</button>;
  else if (aboveCap) action = <button className="btn block" disabled>Quote is above your cap</button>;
  else if (balance !== undefined && balance < units) action = <button className="btn block" disabled>Insufficient USDC balance</button>;
  else if (needsApproval) action = (
    <button className="btn block primary" disabled={busy}
      onClick={() => approve.writeContract({ address: USDC, abi: erc20Abi, functionName: "approve", args: [SHAREROUTE_ADDRESS!, units!], dataSuffix: DATA_SUFFIX, chainId: base.id })}>
      {approve.isPending ? "Confirm in wallet" : approveRx.isLoading ? "Approving" : `Approve ${usd(spendUsd)} USDC`}
    </button>
  );
  else action = (
    <button className="btn block primary" disabled={busy} onClick={submit}>
      {exec.isPending ? "Confirm in wallet" : execRx.isLoading ? "Confirming on Base" : mode === "swap" ? `Buy ${quote?.shares.toFixed(4)} ${ticker} shares` : "Place standing order"}
    </button>
  );

  const logs = execRx.data?.logs ?? [];
  const filled = parseEventLogs({ abi: shareRouteAbi, eventName: "SwapExecuted", logs })[0]?.args;
  const created = parseEventLogs({ abi: shareRouteAbi, eventName: "OrderCreated", logs })[0]?.args;
  const err = approve.error || exec.error || execRx.error;
  const tx = exec.data ?? approve.data;
  const balanceUsd = balance === undefined ? null : Number(formatUnits(balance, 6));

  return (
    <aside className="panel ticket" aria-label="Order ticket">
      <div className="seg" role="group" aria-label="Order type">
        <button type="button" aria-pressed={mode === "swap"} onClick={() => setMode("swap")}>Instant swap</button>
        <button type="button" aria-pressed={mode === "order"} onClick={() => setMode("order")}>Standing order</button>
      </div>

      <div className="field">
        <div className="field-head">
          <label htmlFor="amt">{unit === "shares" ? `${ticker} shares to buy` : "USDC to spend"}</label>
          <span className="mini-seg" role="group" aria-label="Amount unit">
            <button type="button" aria-pressed={unit === "shares"} onClick={() => { setUnit("shares"); setAmount("1"); }}>Shares</button>
            <button type="button" aria-pressed={unit === "usdc"} onClick={() => { setUnit("usdc"); setAmount("100"); }}>USDC</button>
          </span>
        </div>
        <div className="amt">
          <input id="amt" className="num" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
          <span>{unit === "shares" ? "SH" : "USDC"}</span>
        </div>
        <div className="chips">
          {unit === "shares"
            ? ["1", "10", "100"].map((v) => <button type="button" key={v} onClick={() => setAmount(v)}>{v}</button>)
            : balanceUsd !== null
              ? [[0.25, "25%"], [0.5, "50%"], [1, "Max"]].map(([f, l]) => <button type="button" key={l as string} onClick={() => setAmount((Math.floor(balanceUsd * (f as number) * 100) / 100).toString())}>{l}</button>)
              : ["100", "1000", "10000"].map((v) => <button type="button" key={v} onClick={() => setAmount(v)}>{Number(v).toLocaleString("en-US")}</button>)}
          {balanceUsd !== null && <small className="num">Balance {usd(balanceUsd)}</small>}
        </div>
      </div>

      <div className="field">
        <span className="lab">{mode === "swap" ? "Most you pay against NAV" : "Fill when the pool is at least this far under NAV"}</span>
        <div className="seg four" role="group" aria-label="Basis limit">
          {CAPS.map((d) => (
            <button type="button" key={d} aria-pressed={d === cap} onClick={() => setCap(d)}>
              {mode === "swap" && d === 0.5 ? "+50 bps" : `\u2212${d * 100} bps`}
            </button>
          ))}
        </div>
      </div>

      <dl className="lines num" aria-busy={mode === "swap" && quoting}>
        {mode === "swap" ? (
          <>
            <div><dt>You pay</dt><dd>{quote ? usd(quote.usdc) : "..."}</dd></div>
            <div><dt>B20 tokens delivered</dt><dd>{quote ? `${quote.tokens.toFixed(6)} ${row.symbol}` : "..."}</dd></div>
            <div><dt>Multiplier</dt><dd>{multiplier(row.multiplier)}</dd></div>
            <div className="strong"><dt>Shares received</dt><dd>{quote ? `${quote.shares.toFixed(6)} ${ticker}` : "..."}</dd></div>
            <div><dt>Average price per token</dt><dd>{quote ? usd(quote.avgPrice) : "..."}</dd></div>
            <div><dt>Against NAV, fees included</dt><dd className={aboveCap ? "down" : "amber"}>{quote ? bps(quote.basis) : "..."}</dd></div>
            <div><dt>Your ceiling per token</dt><dd>{usd(limitTokenPrice)}</dd></div>
          </>
        ) : (
          <>
            <div><dt>Limit per token</dt><dd className="amber">{usd(limitTokenPrice)}</dd></div>
            <div><dt>Limit per share</dt><dd>{usd(limitSharePrice)}</dd></div>
            <div className="strong"><dt>Shares at the limit</dt><dd>{orderShares ? `${orderShares.toFixed(6)} ${ticker}` : "..."}</dd></div>
            <div><dt>USDC escrowed</dt><dd>{units ? usd(spendUsd) : "..."}</dd></div>
            <div><dt>Filler tip</dt><dd>{tipBps} bps</dd></div>
            <div><dt>Pool now</dt><dd>{row.discountPct === null ? "n/a" : bps(row.discountPct)}</dd></div>
            <div><dt>Expires</dt><dd>{etStamp(expiry)}</dd></div>
          </>
        )}
      </dl>

      {mode === "order" && (
        <details className="terms">
          <summary>Order terms</summary>
          <div className="field">
            <span className="lab">Expiry</span>
            <div className="seg" role="group" aria-label="Expiry">
              {resumeAt && <button type="button" aria-pressed={life === "resume"} onClick={() => setLife("resume")}>Next feed resume</button>}
              <button type="button" aria-pressed={life === "week"} onClick={() => setLife("week")}>7 days</button>
              <button type="button" aria-pressed={life === "month"} onClick={() => setLife("month")}>29 days</button>
            </div>
          </div>
          <div className="two">
            <label>Filler tip, bps<input className="num" inputMode="numeric" value={tip} onChange={(e) => setTip(e.target.value.replace(/\D/g, ""))} /></label>
            <label>Feed quiet hours<input className="num" inputMode="decimal" value={silence} onChange={(e) => setSilence(e.target.value.replace(/[^0-9.]/g, ""))} /></label>
          </div>
        </details>
      )}

      {action}
      {!SHAREROUTE_ADDRESS && <p className="note missing">Sending turns on once the ShareRoute contract address is set. The preview below is the exact call.</p>}
      {!SHAREROUTE_ADDRESS && plan && <TxPreview plan={plan} open={isConnected} />}

      <p className="note" aria-live="polite">
        {quoteError && mode === "swap" ? <span className="down">{quoteError}</span>
          : aboveCap ? <>The pool is {pct(quote!.basis)} from NAV for this size. Raise the ceiling or <button type="button" className="link" onClick={() => setMode("order")}>leave a standing order</button>.</>
          : mode === "swap" && quote ? <>Quoted by Aerodrome Metaquoter at block <span className="num">{quote.block.toLocaleString("en-US")}</span></>
          : mode === "order" ? "Anyone can fill it once the pool reaches your limit. Cancel any time and the USDC returns." : "Quoting the live pool"}
      </p>
      {err && <p className="note down" role="alert">{(err as { shortMessage?: string }).shortMessage ?? err.message}</p>}
      {filled && <p className="receipt">Received <b className="num">{Number(formatUnits(filled.sharesOutWad, 18)).toFixed(6)} {ticker} shares</b> for <b className="num">{usd(Number(formatUnits(filled.usdcSpent, 6)))}</b></p>}
      {created && <p className="receipt">Order <b className="num">#{String(created.id)}</b> is live. <Link href="/orders">Track it in Orders</Link></p>}
      {tx && <p className="note"><a href={`https://basescan.org/tx/${tx}`} target="_blank" rel="noreferrer" className="num">Transaction {tx.slice(0, 10)}</a> {execRx.isSuccess ? "confirmed" : approveRx.isSuccess && !exec.data ? "approved" : "pending"}</p>}
    </aside>
  );
}
