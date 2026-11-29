import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { outcome } from "../src/lib/history.ts";

const d = JSON.parse(readFileSync(new URL("../data/discount.json", import.meta.url)));
const bt = JSON.parse(readFileSync(new URL("../data/bid_backtest.json", import.meta.url)));
const all = Object.values(d.tokens).flatMap((t) => t.silences ?? []);

for (const k of ["0.01", "0.015", "0.02", "0.03"]) {
  test("app fill maths matches bid_backtest.py at " + k, () => {
    const o = outcome(all, Number(k));
    assert.equal(o.silences, bt[k].silences);
    assert.equal(o.fills, bt[k].fills);
    assert.equal(o.wins, bt[k].wins);
    assert.ok(Math.abs(o.mean - bt[k].mean_saving_pct_per_fill) < 0.002);
    assert.ok(Math.abs(o.worst - bt[k].worst_fill_pct) < 0.002);
  });
}
