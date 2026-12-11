// The keeper script against a Base mainnet fork: start `anvil --fork-url https://mainnet.base.org --hardfork base:Denim --port 8551`
// (Foundry 1.9+), run `forge build` in contracts/, then `FORK_RPC_URL=http://127.0.0.1:8551 npm test`.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { createPublicClient, createTestClient, createWalletClient, encodeDeployData, http, parseAbi, parseEventLogs } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { base } from "viem/chains";
import { Attribution } from "ox/erc8021";
import { USDC, erc20Abi, shareRouteAbi } from "../src/lib/abi.ts";

const url = process.env.FORK_RPC_URL;
const run = promisify(execFile);

test("keeper fills the order in range, earns the tip, and leaves the order out of range alone", { skip: !url, timeout: 600_000 }, async () => {
  const transport = http(url, { timeout: 300_000 });
  const pub = createPublicClient({ chain: base, transport, pollingInterval: 250 });
  const anvil = createTestClient({ chain: base, transport, mode: "anvil" });
  const owner = privateKeyToAccount(generatePrivateKey());
  const keeperKey = generatePrivateKey(); // fresh each run, so it holds no USDC before the fill
  const keeper = privateKeyToAccount(keeperKey);
  const whale = "0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb"; // Morpho Blue
  await anvil.impersonateAccount({ address: whale });
  for (const address of [owner.address, keeper.address, whale]) await anvil.setBalance({ address, value: 10n ** 18n });
  const wallet = createWalletClient({ chain: base, transport, account: owner });
  const send = (hash) => pub.waitForTransactionReceipt({ hash });

  const market = JSON.parse(readFileSync(new URL("../../spikes/venue/markets.json", import.meta.url))).find((m) => m.symbol === "NVDAc");
  const artifact = JSON.parse(readFileSync(new URL("../../contracts/out/ShareRoute.sol/ShareRoute.json", import.meta.url)));
  const { contractAddress: router } = await send(await wallet.sendTransaction({
    data: encodeDeployData({ abi: artifact.abi, bytecode: artifact.bytecode.object, args: [USDC, owner.address] }),
  }));
  await send(await wallet.writeContract({ address: router, abi: parseAbi(["function setMarket(address,address,address,bool)"]), functionName: "setMarket", args: [market.stock, market.feed, market.pool, true] }));
  await send(await createWalletClient({ chain: base, transport, account: whale }).writeContract({
    address: USDC, abi: parseAbi(["function transfer(address,uint256) returns (bool)"]), functionName: "transfer", args: [owner.address, 40_000000n],
  }));
  await send(await wallet.writeContract({ address: USDC, abi: erc20Abi, functionName: "approve", args: [router, 40_000000n] }));

  const { timestamp } = await pub.getBlock();
  const expiry = Number(timestamp) + 86_400;
  const create = async (maxBasisBps) => send(await wallet.writeContract({
    address: router, abi: shareRouteAbi, functionName: "createOrder", args: [market.stock, 20_000000n, maxBasisBps, 20, expiry, 0],
  }));
  await create(200); // 2% over NAV: the pool is inside it
  await create(-500); // 5% under NAV: the pool is nowhere near

  const order = async (id) => (await pub.readContract({ address: router, abi: shareRouteAbi, functionName: "orders", args: [id] }));
  const held = (token, who) => pub.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [who] });
  const stockBefore = await held(market.stock, owner.address);

  const cli = fileURLToPath(new URL("../keeper/fill.mjs", import.meta.url));
  const env = { ...process.env, RPC_URL: url, NEXT_PUBLIC_SHAREROUTE_ADDRESS: router, KEEPER_PRIVATE_KEY: keeperKey, NEXT_PUBLIC_BUILDER_CODE: "bc_fvuxs5r7" };
  const { stdout } = await run(process.execPath, [cli, "--once"], { env, timeout: 500_000 });
  console.log(stdout);

  // in range: spent, and the owner holds the stock
  const [, , , , , , , , leftA] = await order(1n);
  assert.ok(leftA < 100n, `order 1 should be spent, ${leftA} left`);
  assert.ok((await held(market.stock, owner.address)) > stockBefore, "owner received NVDAc");

  const hash = stdout.match(/#1 filled: .* tx (0x[0-9a-f]{64})/)?.[1];
  assert.ok(hash, "keeper reported the fill");
  const receipt = await pub.getTransactionReceipt({ hash });
  const [filled] = parseEventLogs({ abi: shareRouteAbi, eventName: "OrderFilled", logs: receipt.logs });
  assert.equal(receipt.from.toLowerCase(), keeper.address.toLowerCase());
  assert.equal(await held(USDC, keeper.address), (filled.args.usdcSpent * 20n) / 10_000n, "keeper earned exactly the tip");
  assert.ok((await held(USDC, keeper.address)) > 0n);
  const suffix = Attribution.toDataSuffix({ codes: ["bc_fvuxs5r7"] }).slice(2);
  assert.ok((await pub.getTransaction({ hash })).input.endsWith(suffix), "fill carries the ERC-8021 suffix");

  // out of range: untouched
  const [, , , , , , , , leftB] = await order(2n);
  assert.equal(leftB, 20_000000n, "order 2 must be left alone");
  assert.match(stdout, /#2 left alone: Pool is above the limit/);
});
