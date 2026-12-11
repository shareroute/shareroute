import test from "node:test";
import assert from "node:assert/strict";
import { walletList } from "../src/lib/wallets.ts";

const sdk = { id: "coinbaseWalletSDK", type: "coinbaseWallet" };
const generic = { id: "injected", type: "injected" };
const rabby = { id: "io.rabby", type: "injected" };
const metamask = { id: "io.metamask", type: "injected" };

test("every announced wallet is listed first and the generic duplicate is dropped", () => {
  assert.deepEqual(walletList([sdk, generic, rabby, metamask], true), [rabby, metamask, sdk]);
});

test("a wallet that does not announce itself is still reachable, and no wallet means no dead entry", () => {
  assert.deepEqual(walletList([sdk, generic], true), [sdk, generic]);
  assert.deepEqual(walletList([sdk, generic], false), [sdk]);
});
