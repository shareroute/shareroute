"use client";
import { useCallback, useEffect, useState } from "react";
import { formatUnits } from "viem";
import { useAccount, usePublicClient, useWaitForTransactionReceipt, useWriteContract } from "wagmi";
import { base } from "wagmi/chains";
import { SHAREROUTE_ADDRESS, shareRouteAbi } from "@/lib/abi";
import { DATA_SUFFIX } from "@/lib/wagmi";
import { etStamp, short, usd } from "@/lib/format";
import type { Row } from "@/lib/types";

type OrderItem = { id: bigint; stock: string; usdc: bigint; bps: number; expiry: number; status: "open" | "expired" | "closed" };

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
    if (!client || !address || !SHAREROUTE_ADDRESS) return;
    const contract = { address: SHAREROUTE_ADDRESS, abi: shareRouteAbi } as const;
    try {
      // ponytail: reads every order id; add an owner index onchain if lastId reaches the thousands
      const lastId = await client.readContract({ ...contract, functionName: "lastId" });
      const ids = Array.from({ length: Number(lastId) }, (_, i) => lastId - BigInt(i));
      const orders = await client.multicall({ allowFailure: false, contracts: ids.map((id) => ({ ...contract, functionName: "orders" as const, args: [id] as const })) });
      setBids(orders.flatMap((o, i) => {
        const [owner, expiry, , bps, , stock, , , remaining] = o;
        if (owner.toLowerCase() !== address.toLowerCase()) return [];
        const status = remaining === 0n ? "closed" : expiry * 1000 < Date.now() ? "expired" : "open";
        return [{ id: ids[i], stock, usdc: remaining, bps, expiry, status } satisfies OrderItem];
      }));
      setErr(null);
    } catch (e) {
      setErr((e as { shortMessage?: string }).shortMessage ?? String(e));
    }
  }, [client, address]);
  useEffect(() => { load(); }, [load, refresh, nonce]);

  const sym = (a: string) => rows.find((r) => r.token.toLowerCase() === a.toLowerCase())?.symbol ?? short(a);
  let body: React.ReactNode;
  if (!SHAREROUTE_ADDRESS) body = <div className="empty">Standing 24/7 basis orders and share-exact receipts appear here when connected to a deployed ShareRoute contract on Base.</div>;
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
        {b.status !== "closed" && (
          <button className="btn sm ghost" disabled={cancel.isPending || rx.isLoading}
            onClick={() => cancel.writeContract({ address: SHAREROUTE_ADDRESS!, abi: shareRouteAbi, functionName: "cancelOrder", args: [b.id], dataSuffix: DATA_SUFFIX, chainId: base.id })}>Cancel</button>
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
