"use client";
import { useCallback, useEffect, useState } from "react";
import { formatUnits, type Address, type PublicClient } from "viem";
import { usePublicClient } from "wagmi";
import { useWallet } from "@/lib/useWallet";
import { DEPLOY_BLOCK, SHAREROUTE_ADDRESS, shareRouteAbi } from "@/lib/abi";
import { readOrders, type Reader } from "@/lib/orders";
import { short, usd } from "@/lib/format";
import type { Row } from "@/lib/types";
import { Connect } from "../Connect";

type Receipt = { tx: string; block: bigint; stock: Address; spent: bigint; shares: bigint; kind: string };

const SPAN = 9_000n; // public RPCs cap a log query near 10k blocks
const RECENT = 45_000n; // about a day, used when the deploy block is not configured

async function readReceipts(client: Reader & Pick<PublicClient, "getBlockNumber" | "getContractEvents">, router: Address, owner: Address): Promise<Receipt[]> {
  const latest = await client.getBlockNumber();
  const start = DEPLOY_BLOCK || (latest > RECENT ? latest - RECENT : 0n);
  const mine = (await readOrders(client, router)).filter((o) => o.owner.toLowerCase() === owner.toLowerCase());
  const ranges: [bigint, bigint][] = [];
  for (let from = start; from <= latest; from += SPAN) ranges.push([from, from + SPAN - 1n < latest ? from + SPAN - 1n : latest]);
  const out: Receipt[] = [];
  for (let i = 0; i < ranges.length; i += 6) {
    await Promise.all(ranges.slice(i, i + 6).map(async ([fromBlock, toBlock]) => {
      const base = { address: router, abi: shareRouteAbi, fromBlock, toBlock } as const;
      const [swaps, fills] = await Promise.all([
        client.getContractEvents({ ...base, eventName: "SwapExecuted", args: { buyer: owner } }),
        mine.length ? client.getContractEvents({ ...base, eventName: "OrderFilled", args: { id: mine.map((o) => o.id) } }) : Promise.resolve([]),
      ]);
      for (const s of swaps) out.push({ tx: s.transactionHash, block: s.blockNumber, stock: s.args.stock!, spent: s.args.usdcSpent!, shares: s.args.sharesOutWad!, kind: "Swap" });
      for (const f of fills) out.push({ tx: f.transactionHash, block: f.blockNumber, stock: mine.find((o) => o.id === f.args.id)!.stock, spent: f.args.usdcSpent!, shares: f.args.sharesOutWad!, kind: `Order #${f.args.id}` });
    }));
  }
  return out.sort((a, b) => Number(b.block - a.block));
}

export function Receipts({ rows }: { rows: Row[] }) {
  const { address } = useWallet();
  const client = usePublicClient();
  const [list, setList] = useState<Receipt[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!client || !address || !SHAREROUTE_ADDRESS) return;
    try {
      setList(await readReceipts(client, SHAREROUTE_ADDRESS, address));
      setErr(null);
    } catch (e) {
      setErr((e as { shortMessage?: string }).shortMessage ?? String(e));
    }
  }, [client, address]);
  useEffect(() => {
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const sym = (a: string) => rows.find((r) => r.token.toLowerCase() === a.toLowerCase())?.symbol ?? short(a);

  if (!SHAREROUTE_ADDRESS) return <div className="empty"><strong>Share-adjusted receipts</strong><p>Each buy is listed from its onchain event with the USDC spent and the underlying shares received.</p></div>;
  if (!address) return <div className="empty"><strong>Connect to see your receipts</strong><p>Receipts are read from ShareRoute events for your address.</p><Connect /></div>;
  if (err) return <div className="empty"><strong>Could not read receipts</strong><p>{err}</p><button type="button" className="btn sm" onClick={load}>Retry</button></div>;
  if (!list) return <div className="skeleton" aria-label="Reading your receipts from Base" />;
  if (!list.length) return <div className="empty"><strong>No buys yet</strong><p>Your first swap or filled order shows here with its share count.</p></div>;
  return (
    <table className="grid-table">
      <thead><tr><th>Buy</th><th>Type</th><th>USDC spent</th><th>Shares received</th><th>Transaction</th></tr></thead>
      <tbody>
        {list.map((r) => (
          <tr key={r.tx + r.kind}>
            <td data-label="Buy"><b>{sym(r.stock)}</b></td>
            <td data-label="Type">{r.kind}</td>
            <td data-label="USDC spent" className="num">{usd(Number(formatUnits(r.spent, 6)))}</td>
            <td data-label="Shares received" className="num">{Number(formatUnits(r.shares, 18)).toFixed(6)}</td>
            <td data-label="Transaction"><a className="num" href={`https://basescan.org/tx/${r.tx}`} target="_blank" rel="noreferrer">{r.tx.slice(0, 10)}</a></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
