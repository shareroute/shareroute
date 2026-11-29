"use client";
import { useCallback, useEffect, useState } from "react";
import { formatUnits, type Log } from "viem";
import { useAccount, usePublicClient, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { BID_ADDRESS, DEPLOY_BLOCK, shareRouteAbi } from "@/lib/abi";
import { DATA_SUFFIX } from "@/lib/wagmi";
import { etStamp, short, usd } from "@/lib/format";
import type { Row } from "@/lib/types";

type OrderItem = {
  id: bigint;
  stock: string;
  usdc: bigint;
  bps: number;
  multiplierWad: bigint;
  expiry: number;
  status: "open" | "filled" | "cancelled" | "expired";
};
const LOOKBACK = 40_000n;

export function MyBids({ rows, refresh }: { rows: Row[]; refresh: number }) {
  const { address } = useAccount();
  const client = usePublicClient();
  const [bids, setBids] = useState<OrderItem[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cancel = useWriteContract();
  const rx = useWaitForTransactionReceipt({ hash: cancel.data });
  const [nonce, setNonce] = useState(0);
  useEffect(() => { if (rx.isSuccess) setNonce((n) => n + 1); }, [rx.isSuccess]);

  const load = useCallback(async () => {
    if (!client || !address || !BID_ADDRESS) return;
    try {
      const latest = await client.getBlockNumber();
      const fromBlock = DEPLOY_BLOCK ?? (latest > LOOKBACK ? latest - LOOKBACK : 0n);
      const [created, filled, cancelled, expired] = await Promise.all([
        client.getContractEvents({ address: BID_ADDRESS, abi: shareRouteAbi, eventName: "OrderCreated", args: { owner: address }, fromBlock, toBlock: latest }),
        client.getContractEvents({ address: BID_ADDRESS, abi: shareRouteAbi, eventName: "OrderFilled", fromBlock, toBlock: latest }),
        client.getContractEvents({ address: BID_ADDRESS, abi: shareRouteAbi, eventName: "OrderCancelled", fromBlock, toBlock: latest }),
        client.getContractEvents({ address: BID_ADDRESS, abi: shareRouteAbi, eventName: "OrderExpired", fromBlock, toBlock: latest }),
      ]);
      const end = new Map<string, OrderItem["status"]>();
      const mark = (logs: Log[], s: OrderItem["status"]) => logs.forEach((l) => end.set(String((l as unknown as { args: { id: bigint } }).args.id), s));
      mark(expired, "expired");
      mark(cancelled, "cancelled");
      mark(filled, "filled");
      const out: OrderItem[] = [];
      for (const l of created) {
        const a = l.args as { id: bigint; stock: string; usdcAmount: bigint; maxBasisBps: number; expiry: number; multiplierWad: bigint };
        let status = end.get(String(a.id)) ?? "open";
        if (status === "open" && Number(a.expiry) * 1000 < Date.now()) status = "expired";
        let usdc = a.usdcAmount;
        if (status === "open") {
          const order = await client.readContract({ address: BID_ADDRESS, abi: shareRouteAbi, functionName: "orders", args: [a.id] });
          usdc = order[9];
        }
        out.push({
          id: a.id,
          stock: a.stock,
          usdc,
          bps: Number(a.maxBasisBps),
          multiplierWad: a.multiplierWad,
          expiry: Number(a.expiry),
          status,
        });
      }
      setBids(out.reverse());
      setErr(null);
    } catch (e) {
      setErr((e as { shortMessage?: string }).shortMessage ?? String(e));
    }
  }, [client, address]);
  useEffect(() => { load(); }, [load, refresh, nonce]);

  const sym = (a: string) => rows.find((r) => r.token.toLowerCase() === a.toLowerCase())?.symbol ?? short(a);
  let body: React.ReactNode;
  if (!BID_ADDRESS) body = <div className="empty">Standing 24/7 basis orders and share-exact receipts appear here when connected to a deployed ShareRoute contract on Base.</div>;
  else if (!address) body = <div className="empty">Connect a Base wallet to view your active orders and share-adjusted fills.</div>;
  else if (err) body = <div className="empty">Could not read orders: {err}</div>;
  else if (!bids) body = <div className="empty">Reading your ShareRoute orders from Base...</div>;
  else if (!bids.length) body = <div className="empty">No standing orders from {short(address)} yet. Execute an instant swap or place a 24/7 NAV basis order in the ticket.</div>;
  else body = bids.map((b) => (
    <div className="brow num" key={String(b.id)}>
      <span>#{String(b.id)}</span>
      <span className="sym">{sym(b.stock)}</span>
      <span>{usd(Number(formatUnits(b.usdc, 6)))}</span>
      <span>{b.bps >= 0 ? `+${(b.bps / 100).toFixed(2)}%` : `${(b.bps / 100).toFixed(2)}%`} · {etStamp(b.expiry * 1000)}</span>
      <span><span className={`badge ${b.status}`}>{b.status}</span></span>
      <span className="right">
        {b.status === "open" && (
          <button className="btn sm ghost" disabled={cancel.isPending || rx.isLoading}
            onClick={() => cancel.writeContract({ address: BID_ADDRESS!, abi: shareRouteAbi, functionName: "cancelOrder", args: [b.id], dataSuffix: DATA_SUFFIX })}>Cancel</button>
        )}
      </span>
    </div>
  ));

  return (
    <section className="bids" aria-label="My standing orders">
      <h3>Standing 24/7 NAV Basis Orders</h3>
      <div className="rows">{body}</div>
      {cancel.error && <p className="note bad">{(cancel.error as { shortMessage?: string }).shortMessage ?? cancel.error.message}</p>}
    </section>
  );
}
