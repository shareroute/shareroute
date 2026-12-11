// Standing orders: read them, and find the largest amount a filler can execute right now.
// Framework free so the web app and keeper/fill.mjs run the same check.
import { BaseError, ContractFunctionRevertedError, type Address, type PublicClient } from "viem";
import { shareRouteAbi } from "./abi.ts";

const BPS = 10_000n;
const MIN_FILL = 1_000_000n; // $1
/** Only used as msg.sender of an eth_call: the check needs a caller that can receive the tip. */
export const PROBE_CALLER: Address = "0x000000000000000000000000000000000000dEaD";

export type Reader = Pick<PublicClient, "readContract" | "multicall" | "simulateContract">;

export type Order = {
  id: bigint; owner: Address; expiry: number; minSilence: number; maxBasisBps: number; tipBps: number;
  stock: Address; feed: Address; pool: Address; remaining: bigint;
};
export type OrderStatus = "open" | "expired" | "closed";

/** A filled order can keep a few raw units of rounding; under one cent it is done. */
const DUST = 10_000n;

export const orderStatus = (o: Order, nowS = Date.now() / 1000): OrderStatus =>
  o.remaining < DUST ? "closed" : o.expiry <= nowS ? "expired" : "open";

/** Newest first. ponytail: reads every id; index by owner from events once lastId reaches the thousands. */
export async function readOrders(client: Reader, router: Address): Promise<Order[]> {
  const contract = { address: router, abi: shareRouteAbi } as const;
  const lastId = await client.readContract({ ...contract, functionName: "lastId" });
  const ids = Array.from({ length: Number(lastId) }, (_, i) => lastId - BigInt(i));
  const out = await client.multicall({
    allowFailure: false,
    contracts: ids.map((id) => ({ ...contract, functionName: "orders" as const, args: [id] as const })),
  });
  return out.map((o, i) => {
    const [owner, expiry, minSilence, maxBasisBps, tipBps, stock, feed, pool, remaining] = o;
    return { id: ids[i], owner, expiry, minSilence, maxBasisBps, tipBps, stock, feed, pool, remaining };
  });
}

/** Largest usdcIn whose charge (spend plus tip) fits in the order. */
export const maxFill = (remaining: bigint, tipBps: number) => (remaining * BPS) / (BPS + BigInt(tipBps));

const REASONS: Record<string, string> = {
  PriceAboveLimit: "Pool is above the limit",
  NoFill: "Pool is above the limit",
  FeedTooFresh: "Waiting for the feed to go quiet",
  FeedTooOld: "Chainlink round is too old",
  MarketDisabled: "Market is paused",
  NotOpen: "Order is closed",
  PastExpiry: "Order has expired",
};

export function revertReason(e: unknown): string {
  if (e instanceof BaseError) {
    const r = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (r instanceof ContractFunctionRevertedError) {
      const name = (r.data?.errorName === "Error" ? r.reason : r.data?.errorName ?? r.reason) ?? "";
      if (name === "SPL") return REASONS.PriceAboveLimit; // the pool refuses a price limit it has already passed
      return REASONS[name] ?? (name || e.shortMessage);
    }
    return e.shortMessage;
  }
  return String(e);
}

export type Fill =
  | { ok: true; usdcIn: bigint; spent: bigint; stockOut: bigint; sharesOutWad: bigint; tip: bigint }
  | { ok: false; reason: string; rpcError: boolean };

/** Simulates fillOrder itself, from the full size down, so "fillable" means exactly what the contract will accept. */
export async function findFill(client: Reader, router: Address, order: Order, account: Address = PROBE_CALLER): Promise<Fill> {
  const status = orderStatus(order);
  if (status !== "open") return { ok: false, reason: status === "closed" ? REASONS.NotOpen : REASONS.PastExpiry, rpcError: false };
  const max = maxFill(order.remaining, order.tipBps);
  if (max === 0n) return { ok: false, reason: "Order is too small to fill", rpcError: false };
  const sizes = [max, max / 4n, max / 16n, max / 64n].filter((s, i) => i === 0 || s >= MIN_FILL);
  let reason = "";
  let rpcError = false;
  for (const usdcIn of sizes) {
    try {
      const { result } = await client.simulateContract({
        address: router, abi: shareRouteAbi, functionName: "fillOrder", args: [order.id, usdcIn], account,
      });
      const [spent, stockOut, sharesOutWad] = result;
      return { ok: true, usdcIn, spent, stockOut, sharesOutWad, tip: (spent * BigInt(order.tipBps)) / BPS };
    } catch (e) {
      const reverted = e instanceof BaseError && !!e.walk((x) => x instanceof ContractFunctionRevertedError);
      reason ||= revertReason(e);
      rpcError ||= !reverted;
      if (!reverted) break;
    }
  }
  return { ok: false, reason, rpcError };
}
