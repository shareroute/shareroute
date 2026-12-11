// Every market figure is read in one multicall at one pinned block: Chainlink round, pool slot0, B20 multiplier and
// the Metaquoter at three sizes. Spot and executable basis in a row therefore always belong to the same state.
import { parseAbi, type Address } from "viem";
import { publicClient } from "./client.ts";
import { basisPct, poolPrice } from "./price.ts";
import { METAQUOTER, quoterAbi } from "./quote.ts";
import { USDC } from "./abi.ts";
import type { Row } from "./types.ts";

const abi = parseAbi([
  "function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)",
  "function slot0() view returns (uint160, int24, uint16, uint16, uint16, bool)",
  "function multiplier() view returns (uint256)",
]);
const FEED_DECIMALS = 8;
export const DEPTH = [1_000, 10_000, 100_000] as const;
const PER_ROW = 3 + DEPTH.length;

export async function readLive(rows: Row[]): Promise<{ rows: Row[]; block: number }> {
  const blockNumber = await publicClient.getBlockNumber();
  const out = await publicClient.multicall({
    allowFailure: true,
    blockNumber,
    batchSize: 0, // one eth_call, so nothing is split across states
    contracts: rows.flatMap((r) => [
      { address: r.feed as Address, abi, functionName: "latestRoundData" as const },
      { address: (r.pool?.address ?? r.feed) as Address, abi, functionName: "slot0" as const },
      { address: r.token as Address, abi, functionName: "multiplier" as const },
      ...DEPTH.map((size) => ({
        address: METAQUOTER, abi: quoterAbi, functionName: "quoteExactInputSingleV3" as const,
        args: [(r.pool?.address ?? r.feed) as Address, USDC, BigInt(size) * 1_000_000n, 0n] as const,
      })),
    ]),
  });
  return {
    block: Number(blockNumber),
    rows: rows.map((r, i) => {
      const [round, slot0, multiplier, ...quoted] = out.slice(i * PER_ROW, (i + 1) * PER_ROW);
      if (round.status !== "success") throw new Error(`no Chainlink round for ${r.symbol}`);
      const [, answer, , updatedAt] = round.result as unknown as readonly [bigint, bigint, bigint, bigint, bigint];
      const frozen = Number(answer) / 10 ** FEED_DECIMALS;
      const mult = multiplier.status === "success" ? Number(multiplier.result as bigint) / 1e18 : r.multiplier;
      const pool = r.pool && slot0.status === "success"
        ? { ...r.pool, price: poolPrice((slot0.result as unknown as readonly bigint[])[0], r.pool.usdcIsToken0, r.decimals), source: "slot0" as const }
        : r.pool;
      const [usdc1k, usdc10k, usdc100k] = DEPTH.map((size, k) => {
        const q = quoted[k];
        if (!pool || q.status !== "success") return null;
        const tokens = Number((q.result as unknown as readonly bigint[])[0]) / 10 ** r.decimals;
        return tokens > 0 ? basisPct(size / tokens, frozen) : null;
      });
      return {
        ...r, frozen, frozenAt: Number(updatedAt), multiplier: mult, shareNav: frozen / mult, pool,
        discountPct: pool ? basisPct(pool.price, frozen) : null,
        quotes: { usdc1k, usdc10k, usdc100k },
      };
    }),
  };
}
