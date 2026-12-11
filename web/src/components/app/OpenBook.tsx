"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatUnits } from "viem";
import { usePublicClient, useSwitchChain, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { useWallet } from "@/lib/useWallet";
import { base } from "wagmi/chains";
import { HOOK_GAS_HEADROOM, SHAREROUTE_ADDRESS, shareRouteAbi } from "@/lib/abi";
import { DATA_SUFFIX } from "@/lib/wagmi";
import { findFill, orderStatus, readOrders, type Fill, type Order } from "@/lib/orders";
import { bps, etStamp, short, usd } from "@/lib/format";
import type { Row } from "@/lib/types";

type Line = { order: Order; fill: Fill };

export function OpenBook({ rows }: { rows: Row[] }) {
  const { address, chainId } = useWallet();
  const { switchChain } = useSwitchChain();
  const client = usePublicClient();
  const [lines, setLines] = useState<Line[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filling, setFilling] = useState<bigint | null>(null);
  const write = useWriteContract();
  const rx = useWaitForTransactionReceipt({ hash: write.data });

  const load = useCallback(async () => {
    if (!client || !SHAREROUTE_ADDRESS) return;
    try {
      const open = (await readOrders(client, SHAREROUTE_ADDRESS)).filter((o) => orderStatus(o) === "open");
      const next = await Promise.all(open.map(async (order) => ({ order, fill: await findFill(client, SHAREROUTE_ADDRESS!, order, address) })));
      setLines(next);
      setErr(null);
    } catch (e) {
      setErr((e as { shortMessage?: string }).shortMessage ?? String(e));
    }
  }, [client, address]);
  useEffect(() => {
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [load, rx.isSuccess]);

  async function fill(order: Order) {
    if (!client || !address || !SHAREROUTE_ADDRESS) return;
    if (chainId !== base.id) return switchChain({ chainId: base.id });
    setFilling(order.id);
    const found = await findFill(client, SHAREROUTE_ADDRESS, order, address); // the price may have moved since the list was read
    if (!found.ok) return load();
    const tx = { address: SHAREROUTE_ADDRESS, abi: shareRouteAbi, functionName: "fillOrder", args: [order.id, found.usdcIn], dataSuffix: DATA_SUFFIX } as const;
    const gas = await client.estimateContractGas({ ...tx, account: address }).then((g) => g + HOOK_GAS_HEADROOM, () => undefined);
    write.writeContract({ ...tx, gas, chainId: base.id });
  }

  const sym = (a: string) => rows.find((r) => r.token.toLowerCase() === a.toLowerCase())?.symbol ?? short(a);

  if (!SHAREROUTE_ADDRESS) {
    return (
      <div className="empty">
        <strong>The open book reads from the contract</strong>
        <p>Every standing order appears here the block after it is placed, flagged the moment it can be filled, with a Fill button any wallet can press for the tip.</p>
        <Link className="btn sm primary" href="/trade?mode=order">Preview a standing order</Link>
      </div>
    );
  }
  if (err) return <div className="empty"><strong>Could not read the book</strong><p>{err}</p><button type="button" className="btn sm" onClick={load}>Retry</button></div>;
  if (!lines) return <div className="skeleton" aria-label="Reading open orders from Base" />;
  if (!lines.length) return <div className="empty"><strong>No open orders right now</strong><p>Place the first one and it appears here for any filler.</p><Link className="btn sm primary" href="/trade?mode=order">Place a standing order</Link></div>;
  return (
    <>
      <table className="grid-table">
        <thead><tr><th>Order</th><th>Left</th><th>Limit vs NAV</th><th>Tip</th><th>Expires</th><th>Fill status</th><th><span className="sr">Action</span></th></tr></thead>
        <tbody>
          {lines.map(({ order: o, fill: f }) => (
            <tr key={String(o.id)}>
              <td data-label="Order"><b>{sym(o.stock)}</b> <span className="muted num">#{String(o.id)} by {short(o.owner)}</span></td>
              <td data-label="Left" className="num">{usd(Number(formatUnits(o.remaining, 6)))}</td>
              <td data-label="Limit vs NAV" className="num">{bps(o.maxBasisBps / 100)}</td>
              <td data-label="Tip" className="num">{o.tipBps} bps</td>
              <td data-label="Expires" className="num">{etStamp(o.expiry * 1000)}</td>
              <td data-label="Fill status">
                {f.ok ? <span className="badge fillable">Fillable now, tip {usd(Number(formatUnits(f.tip, 6)), 4)}</span> : <span className="muted">{f.reason}</span>}
              </td>
              <td className="right">
                {f.ok && (
                  <button type="button" className="btn sm primary" disabled={!address || write.isPending || rx.isLoading} title={address ? undefined : "Connect a wallet to fill"} onClick={() => fill(o)}>
                    {filling === o.id && (write.isPending || rx.isLoading) ? "Filling" : "Fill"}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {write.data && <p className="note"><a href={`https://basescan.org/tx/${write.data}`} target="_blank" rel="noreferrer" className="num">Fill {write.data.slice(0, 10)}</a> {rx.isSuccess ? "confirmed" : "pending"}</p>}
      {write.error && <p className="note down" role="alert">{(write.error as { shortMessage?: string }).shortMessage ?? write.error.message}</p>}
    </>
  );
}
