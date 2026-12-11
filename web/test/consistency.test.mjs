// A buy pays the pool fee and moves the price, so at one block its basis can never be under the spot basis.
import test from "node:test";
import assert from "node:assert/strict";
import { getDesk } from "../src/lib/data.ts";

const EPS = 1e-6; // percent

test("every rendered market row: basis(spot) <= basis($1K) <= basis($10K) <= basis($100K)", { timeout: 120_000 }, async () => {
  const desk = await getDesk();
  assert.ok(desk.rows.length >= 13, "no rows to check");
  for (const r of desk.rows) {
    const chain = [r.discountPct, r.quotes.usdc1k, r.quotes.usdc10k, r.quotes.usdc100k];
    assert.ok(chain.every((v) => typeof v === "number"), `${r.symbol} has a missing figure at block ${desk.block}`);
    chain.slice(1).forEach((v, i) => assert.ok(v >= chain[i] - EPS, `${r.symbol} at block ${desk.block}: ${chain.join(" ")}`));
  }
});
