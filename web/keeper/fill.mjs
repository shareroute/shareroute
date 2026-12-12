#!/usr/bin/env node
// ShareRoute keeper: fills standing orders the contract will accept right now and collects the tip.
//
//   NEXT_PUBLIC_SHAREROUTE_ADDRESS=0x... node keeper/fill.mjs --once --dry-run   # look only
//   NEXT_PUBLIC_SHAREROUTE_ADDRESS=0x... KEEPER_PRIVATE_KEY=0x... node keeper/fill.mjs
//
// Flags: --once, --dry-run, --interval=<seconds, default 15>, --min-tip=<USDC, default 0>
// Env: RPC_URL (defaults to public Base endpoints), CHAIN_ID=84532 for Base Sepolia (default 8453), NEXT_PUBLIC_BUILDER_CODE (ERC-8021 attribution on every fill)
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { createPublicClient, createWalletClient, fallback, formatUnits, http, isAddress, parseEventLogs, parseUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { base, baseSepolia } from "viem/chains";
import { Attribution } from "ox/erc8021";
import { HOOK_GAS_HEADROOM, shareRouteAbi } from "../src/lib/abi.ts";
import { findFill, orderStatus, readOrders, revertReason } from "../src/lib/orders.ts";
import { RPCS } from "../src/lib/rpc.ts";

const usdc = (v) => Number(formatUnits(v, 6)).toFixed(6);

/** One pass over the book. Returns the fills it sent (or would send, on a dry run). */
export async function runOnce({ publicClient, walletClient, router, builderCode, dryRun = false, minTip = 0n, log = console.log }) {
  const account = walletClient?.account;
  const dataSuffix = builderCode ? Attribution.toDataSuffix({ codes: [builderCode] }) : undefined;
  const open = (await readOrders(publicClient, router)).filter((o) => orderStatus(o) === "open");
  log(`${open.length} open order${open.length === 1 ? "" : "s"}`);
  const filled = [];
  // oldest first, one transaction at a time so nonces and pool prices stay in step
  for (const order of open.reverse()) {
    const found = await findFill(publicClient, router, order, account?.address);
    if (!found.ok) {
      log(`#${order.id} left alone: ${found.reason} (limit ${order.maxBasisBps} bps vs NAV)`);
      continue;
    }
    if (found.tip < minTip) {
      log(`#${order.id} left alone: tip ${usdc(found.tip)} USDC is under --min-tip`);
      continue;
    }
    if (dryRun) {
      log(`#${order.id} fillable: spend ${usdc(found.spent)} USDC, tip ${usdc(found.tip)} USDC`);
      filled.push({ id: order.id, spent: found.spent, tip: found.tip });
      continue;
    }
    try {
      const call = { address: router, abi: shareRouteAbi, functionName: "fillOrder", args: [order.id, found.usdcIn], account, dataSuffix };
      const gas = (await publicClient.estimateContractGas(call)) + HOOK_GAS_HEADROOM;
      const hash = await walletClient.writeContract({ ...call, chain: walletClient.chain, gas });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error(`reverted in ${hash}`);
      const [event] = parseEventLogs({ abi: shareRouteAbi, eventName: "OrderFilled", logs: receipt.logs });
      const tip = (event.args.usdcSpent * BigInt(order.tipBps)) / 10_000n;
      log(`#${order.id} filled: spent ${usdc(event.args.usdcSpent)} USDC, ${formatUnits(event.args.sharesOutWad, 18)} shares to the owner, tip ${usdc(tip)} USDC, tx ${hash}`);
      filled.push({ id: order.id, spent: event.args.usdcSpent, tip, hash });
    } catch (e) {
      log(`#${order.id} not filled: ${revertReason(e)}`); // someone else filled it, or the price moved
    }
  }
  return filled;
}

async function main() {
  const { values } = parseArgs({
    options: { once: { type: "boolean" }, "dry-run": { type: "boolean" }, interval: { type: "string", default: "15" }, "min-tip": { type: "string", default: "0" } },
  });
  const router = process.env.NEXT_PUBLIC_SHAREROUTE_ADDRESS;
  if (!router || !isAddress(router)) throw new Error("set NEXT_PUBLIC_SHAREROUTE_ADDRESS to the deployed ShareRoute");
  const key = process.env.KEEPER_PRIVATE_KEY;
  if (!key && !values["dry-run"]) throw new Error("set KEEPER_PRIVATE_KEY, or pass --dry-run to look without sending");

  const chain = process.env.CHAIN_ID === "84532" ? baseSepolia : base;
  const urls = process.env.RPC_URL ? [process.env.RPC_URL] : chain === base ? RPCS : [chain.rpcUrls.default.http[0]];
  const transport = fallback(urls.map((u) => http(u, { timeout: 60_000 })));
  const publicClient = createPublicClient({ chain, transport });
  const walletClient = key ? createWalletClient({ chain, transport, account: privateKeyToAccount(key) }) : undefined;
  if (walletClient) console.log(`keeper ${walletClient.account.address}`);

  const pass = () => runOnce({
    publicClient, walletClient, router, builderCode: process.env.NEXT_PUBLIC_BUILDER_CODE,
    dryRun: values["dry-run"], minTip: parseUnits(values["min-tip"], 6),
  });
  if (values.once) return pass();
  for (;;) {
    await pass().catch((e) => console.error(`pass failed: ${e.shortMessage ?? e.message}`));
    await new Promise((r) => setTimeout(r, Number(values.interval) * 1000));
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e.shortMessage ?? e.message); process.exit(1); });
}
