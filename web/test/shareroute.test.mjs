import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = join(here, "..", "data");

test("venue.json and quotes.json cover all 13 deep Aerodrome CL B20 markets with valid multipliers", () => {
  const venue = JSON.parse(readFileSync(join(dataDir, "venue.json"), "utf8"));
  const quotes = JSON.parse(readFileSync(join(dataDir, "quotes.json"), "utf8"));
  const deep = venue.tokens.filter((t) => !t.excluded);
  assert.equal(deep.length, 13, "expected 13 deep USDC markets");
  const sndk = deep.find((t) => t.symbol === "SNDKc");
  assert.ok(sndk, "SNDKc must be present");
  assert.equal(Number(sndk.multiplier), 8, "SNDKc multiplier must be 8");
  const nvda = deep.find((t) => t.symbol === "NVDAc");
  assert.ok(Number(nvda.multiplier) > 1, "NVDAc multiplier must exceed 1.0");
  assert.equal(quotes.rows.length, 39, "expected 39 Metaquoter rows (13 tokens x 3 order sizes)");
});

test("fills_recomputed.json proves swap-level $1K fill rate is strictly below 1h candle fill rate", () => {
  const fills = JSON.parse(readFileSync(join(dataDir, "fills_recomputed.json"), "utf8"));
  const r2 = fills.by_level["0.02"];
  assert.equal(r2.real_volume_by_order_size["1000"].silences, 47);
  assert.equal(r2.real_volume_by_order_size["1000"].fills, 6);
  assert.equal(r2.real_volume_by_order_size["10000"].fills, 5);
  assert.ok(r2.real_volume_by_order_size["1000"].fill_rate < r2.candle_fill_rate);
});
