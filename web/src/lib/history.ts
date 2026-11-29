import type { Silence } from "./types.ts";

// Same rule as spikes/gap/bid_backtest.py: a fill needs the hourly low to pass the bid by BUFFER,
// the stock is marked at the feed reopen print, minus COST for the round trip.
export const COST = 0.0015;
export const BUFFER = 0.0025;

/** k is the discount as a fraction (0.02 for 2%). */
export function fills(history: Silence[], k: number) {
  return history
    .filter((s) => s.dex_low_pct / 100 <= -(k + BUFFER))
    .map((s) => ({ silence: s, saving: (1 + s.reopen_move_pct / 100) / (1 - k) - 1 - COST }));
}

export function outcome(history: Silence[], k: number) {
  const f = fills(history, k);
  const sv = f.map((x) => x.saving);
  return {
    silences: history.length,
    fills: f.length,
    wins: sv.filter((x) => x > 0).length,
    mean: sv.length ? (100 * sv.reduce((a, b) => a + b, 0)) / sv.length : null,
    worst: sv.length ? 100 * Math.min(...sv) : null,
  };
}
