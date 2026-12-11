import test from "node:test";
import assert from "node:assert/strict";
import { maxFill, orderStatus } from "../src/lib/orders.ts";
import { fillLineBps } from "../src/lib/price.ts";

test("the largest fill plus its tip always fits in the order", () => {
  for (const remaining of [1n, 999n, 1_000_000n, 20_000_000n, 123_456_789n]) {
    for (const tip of [0, 1, 20, 50]) {
      const size = maxFill(remaining, tip);
      const charge = size + (size * BigInt(tip) + 9_999n) / 10_000n; // the contract rounds the tip up
      assert.ok(charge <= remaining, `${remaining} at ${tip} bps charges ${charge}`);
    }
  }
});

test("a filled order with rounding dust left is closed, a live one is open or expired", () => {
  const order = { remaining: 7n, expiry: 2_000 };
  assert.equal(orderStatus(order, 1_000), "closed");
  assert.equal(orderStatus({ ...order, remaining: 20_000_000n }, 1_000), "open");
  assert.equal(orderStatus({ ...order, remaining: 20_000_000n }, 3_000), "expired");
});

test("the fill line is the first whole basis point the executable price is inside", () => {
  assert.equal(fillLineBps(0.0612), 7);
  assert.equal(fillLineBps(-0.1734), -17);
});
