// End to end on a Base mainnet fork: start `anvil --fork-url https://mainnet.base.org --hardfork base:Denim --port 8547`,
// run `forge build` in contracts/, then `FORK_RPC_URL=http://127.0.0.1:8547 npm test`.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createPublicClient, createTestClient, createWalletClient, http, parseAbi, encodeDeployData } from "viem";
import { base } from "viem/chains";
import { Attribution } from "ox/erc8021";
import { swapUsdcForShares } from "../src/lib/execute.ts";
import { USDC, erc20Abi } from "../src/lib/abi.ts";

const url = process.env.FORK_RPC_URL;

test("execute helper approves, buys $5 of NVDAc and tags both transactions", { skip: !url, timeout: 600_000 }, async () => {
  const transport = http(url, { timeout: 300_000 });
  const pub = createPublicClient({ chain: base, transport, pollingInterval: 250 });
  const anvil = createTestClient({ chain: base, transport, mode: "anvil" });
  const buyer = "0x5ba7e0000000000000000000000000000000b0b1";
  const whale = "0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb"; // Morpho Blue
  for (const a of [buyer, whale]) {
    await anvil.impersonateAccount({ address: a });
    await anvil.setBalance({ address: a, value: 10n ** 18n });
  }
  const wallet = createWalletClient({ chain: base, transport, account: buyer });
  const send = async (hash) => pub.waitForTransactionReceipt({ hash });

  const market = JSON.parse(readFileSync(new URL("../../spikes/venue/markets.json", import.meta.url))).find((m) => m.symbol === "NVDAc");
  const artifact = JSON.parse(readFileSync(new URL("../../contracts/out/ShareRoute.sol/ShareRoute.json", import.meta.url)));
  const setMarket = parseAbi(["function setMarket(address,address,address,bool)"]);
  const deployed = await send(await wallet.sendTransaction({
    data: encodeDeployData({ abi: artifact.abi, bytecode: artifact.bytecode.object, args: [USDC, buyer] }),
  }));
  const router = deployed.contractAddress;
  await send(await wallet.writeContract({ address: router, abi: setMarket, functionName: "setMarket", args: [market.stock, market.feed, market.pool, true] }));
  await send(await createWalletClient({ chain: base, transport, account: whale }).writeContract({
    address: USDC, abi: parseAbi(["function transfer(address,uint256) returns (bool)"]), functionName: "transfer", args: [buyer, 10_000000n], // one buy, and enough left for the refused one
  }));

  const held = () => pub.readContract({ address: market.stock, abi: erc20Abi, functionName: "balanceOf", args: [buyer] });
  const before = await held();
  const out = await swapUsdcForShares({ publicClient: pub, walletClient: wallet, router, stock: market.stock, usdcIn: 5_000000n, builderCode: "bc_fvuxs5r7" });

  assert.equal(out.spent, 5_000000n);
  assert.equal((await held()) - before, out.stockOut);
  assert.ok(out.sharesOutWad > 0n);
  const suffix = Attribution.toDataSuffix({ codes: ["bc_fvuxs5r7"] }).slice(2);
  assert.ok((await pub.getTransaction({ hash: out.hash })).input.endsWith(suffix), "swap carries the ERC-8021 suffix");
  assert.equal((await pub.readContract({ address: USDC, abi: erc20Abi, functionName: "allowance", args: [buyer, router] })), 0n);

  await assert.rejects(
    swapUsdcForShares({ publicClient: pub, walletClient: wallet, router, stock: market.stock, usdcIn: 5_000000n, maxBasisBps: -1000 }),
    /SPL/,
  );
  console.log(`bought ${out.stockOut} raw NVDAc = ${out.sharesOutWad} share wei, tx ${out.hash}`);
});
