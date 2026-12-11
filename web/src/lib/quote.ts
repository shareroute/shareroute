// Executable quotes from Aerodrome's Metaquoter (Sourcify verified), read with eth_call.
import { parseAbi, type Address, type PublicClient } from "viem";
import { USDC } from "./abi.ts";

export const METAQUOTER: Address = "0x1dDfeC5058180C207F55BB77D95AcDd0d8227868";

export const quoterAbi = parseAbi([
  "function quoteExactInputSingleV3(address pool, address tokenIn, uint256 amountIn, uint160 sqrtPriceLimitX96) view returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed)",
  "function quoteExactOutputSingleV3(address pool, address tokenIn, uint256 amountOut, uint160 sqrtPriceLimitX96) view returns (uint256 amountIn, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed)",
]);

/** Stock tokens (raw units) received for `usdcIn` (6 decimals). */
type Reader = Pick<PublicClient, "readContract">;

export async function quoteBuy(client: Reader, pool: Address, usdcIn: bigint, blockNumber?: bigint) {
  const [out, , ticks] = await client.readContract({
    blockNumber,
    address: METAQUOTER, abi: quoterAbi, functionName: "quoteExactInputSingleV3", args: [pool, USDC, usdcIn, 0n],
  });
  return { usdcIn, stockOut: out, ticks };
}

/** USDC needed to receive exactly `stockOut` raw stock units. */
export async function quoteExactStock(client: Reader, pool: Address, stockOut: bigint, blockNumber?: bigint) {
  const [usdcIn, , ticks] = await client.readContract({
    blockNumber,
    address: METAQUOTER, abi: quoterAbi, functionName: "quoteExactOutputSingleV3", args: [pool, USDC, stockOut, 0n],
  });
  return { usdcIn, stockOut, ticks };
}
