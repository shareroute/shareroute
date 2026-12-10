// Buy Coinbase B20 stock tokens through ShareRoute. Framework free (viem + ox): copy this file and abi.ts.
import { Attribution } from "ox/erc8021";
import { parseEventLogs, type Account, type Address, type Chain, type Hex, type PublicClient, type Transport, type WalletClient } from "viem";
import { HOOK_GAS_HEADROOM, USDC, erc20Abi, shareRouteAbi } from "./abi.ts";

const BPS = 10_000n;

export type SwapArgs = {
  publicClient: PublicClient;
  walletClient: WalletClient<Transport, Chain, Account>;
  router: Address; // deployed ShareRoute
  stock: Address; // B20 stock token with a registered market
  usdcIn: bigint; // 6 decimals
  maxBasisBps?: number; // ceiling vs Chainlink NAV, -1000 to 500
  slippageBps?: number; // tolerance under the simulated share amount
  builderCode?: string; // ERC-8021 attribution on every transaction sent
};

/** Approves exact USDC if needed, simulates, swaps, and returns the amounts from the SwapExecuted event. */
export async function swapUsdcForShares({
  publicClient, walletClient, router, stock, usdcIn, maxBasisBps = 50, slippageBps = 50,
  builderCode = process.env.NEXT_PUBLIC_BUILDER_CODE,
}: SwapArgs) {
  const { account, chain } = walletClient;
  const dataSuffix: Hex | undefined = builderCode ? Attribution.toDataSuffix({ codes: [builderCode] }) : undefined;
  const mined = async (hash: Hex) => {
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`transaction reverted: ${hash}`);
    return receipt;
  };

  const allowance = await publicClient.readContract({ address: USDC, abi: erc20Abi, functionName: "allowance", args: [account.address, router] });
  if (allowance < usdcIn) {
    await mined(await walletClient.writeContract({
      address: USDC, abi: erc20Abi, functionName: "approve", args: [router, usdcIn], account, chain, dataSuffix,
    }));
  }

  const call = { address: router, abi: shareRouteAbi, functionName: "swapUsdcForShares", account } as const;
  const { result } = await publicClient.simulateContract({ ...call, args: [stock, usdcIn, maxBasisBps, 0n] });
  const minSharesOutWad = (result[2] * (BPS - BigInt(slippageBps))) / BPS;
  const send = { ...call, args: [stock, usdcIn, maxBasisBps, minSharesOutWad] as const, dataSuffix };
  const gas = (await publicClient.estimateContractGas(send)) + HOOK_GAS_HEADROOM;
  const hash = await walletClient.writeContract({ ...send, chain, gas });
  const receipt = await mined(hash);

  const [swap] = parseEventLogs({ abi: shareRouteAbi, eventName: "SwapExecuted", logs: receipt.logs })
    .filter((l) => l.address.toLowerCase() === router.toLowerCase());
  if (!swap) throw new Error(`no SwapExecuted event in ${hash}`);
  const { usdcSpent, stockOut, sharesOutWad } = swap.args;
  return { hash, spent: usdcSpent, stockOut, sharesOutWad };
}
