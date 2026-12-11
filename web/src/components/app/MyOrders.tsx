"use client";
import { useCallback, useEffect, useState } from "react";
import { formatUnits } from "viem";
import { usePublicClient, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { useWallet } from "@/lib/useWallet";
import { base } from "wagmi/chains";
import { SHAREROUTE_ADDRESS, shareRouteAbi } from "@/lib/abi";
import { DATA_SUFFIX } from "@/lib/wagmi";
import { orderStatus, readOrders, type Order } from "@/lib/orders";
import { bps, etStamp, short, usd } from "@/lib/format";
import type { Row } from "@/lib/types";
import { Connect } from "../Connect";

export function MyOrders({ rows }: { rows: Row[] }) {
  const { address } = useWallet();
  const client = usePublicClient();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cancel = useWriteContract();
  const rx = useWaitForTransactionReceipt({ hash: cancel.data });

  const load = useCallback(async () => {
    if (!client || !address || !SHAREROUTE_ADDRESS) return;
    try {
      const all = await readOrders(client, SHAREROUTE_ADDRESS);
      setOrders(all.filter((o) => o.owner.toLowerCase() === address.toLowerCase()));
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

  const sym = (a: string) => rows.find((r) => r.token.toLowerCase() === a.toLowerCase())?.symbol ?? short(a);

  if (!SHAREROUTE_ADDRESS) return <div className="empty"><strong>Your orders show here</strong><p>Each standing order is read straight from the ShareRoute contract: size, NAV limit, expiry and fill status.</p></div>;
  if (!address) return <div className="empty"><strong>Connect to see your orders</strong><p>Orders are held by the contract under your address.</p><Connect /></div>;
  if (err) return <div className="empty"><strong>Could not read your orders</strong><p>{err}</p><button type="button" className="btn sm" onClick={load}>Retry</button></div>;
  if (!orders) return <div className="skeleton" aria-label="Reading your orders from Base" />;
  if (!orders.length) return <div className="empty"><strong>No standing orders yet</strong><p>Pick Standing order in the ticket to bid under NAV while you are away.</p></div>;
  return (
    <>
      <table className="grid-table">
        <thead><tr><th>Order</th><th>Left</th><th>Limit vs NAV</th><th>Expires</th><th>Status</th><th><span className="sr">Action</span></th></tr></thead>
        <tbody>
          {orders.map((o) => {
            const status = orderStatus(o);
            return (
              <tr key={String(o.id)}>
                <td data-label="Order"><b>{sym(o.stock)}</b> <span className="muted num">#{String(o.id)}</span></td>
                <td data-label="Left" className="num">{usd(Number(formatUnits(o.remaining, 6)))}</td>
                <td data-label="Limit vs NAV" className="num">{bps(o.maxBasisBps / 100)}</td>
                <td data-label="Expires" className="num">{etStamp(o.expiry * 1000)}</td>
                <td data-label="Status"><span className={`badge ${status}`}>{status}</span></td>
                <td className="right">
                  {status !== "closed" && (
                    <button type="button" className="btn sm" disabled={cancel.isPending || rx.isLoading}
                      onClick={() => cancel.writeContract({ address: SHAREROUTE_ADDRESS!, abi: shareRouteAbi, functionName: "cancelOrder", args: [o.id], dataSuffix: DATA_SUFFIX, chainId: base.id })}>
                      {status === "expired" ? "Reclaim" : "Cancel"}
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {cancel.error && <p className="note down" role="alert">{(cancel.error as { shortMessage?: string }).shortMessage ?? cancel.error.message}</p>}
    </>
  );
}
