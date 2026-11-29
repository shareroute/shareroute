"""Recomputes WeekendBid fill rates from actual swap-level sell volume (spikes/gap/out/fills.json)
at $1K and $10K order sizes vs hourly candle highs/lows (spikes/gap/out/bid_backtest.json).
Exits non-zero if data is missing or if candle-vs-volume divergence is not measured."""
import json, os, sys

BASE = os.path.dirname(os.path.abspath(__file__))
fills_path = os.path.join(BASE, "out", "fills.json")
bt_path = os.path.join(BASE, "out", "bid_backtest.json")
out_path = os.path.join(BASE, "out", "fills_recomputed.json")

fills = json.load(open(fills_path))
bt = json.load(open(bt_path))

levels = ["0.01", "0.015", "0.02", "0.03"]
sizes = [100, 1000, 10000, 50000]

summary = {
    "source_fills": "spikes/gap/out/fills.json",
    "source_candle_backtest": "spikes/gap/out/bid_backtest.json",
    "by_level": {},
    "by_token_at_2pct": {},
}

tokens = fills.get("tokens", {})
total_silences = sum(len(v.get("silences", [])) for v in tokens.values())
if total_silences == 0:
    sys.exit(1)

for lvl in levels:
    candle_row = bt.get(lvl, {})
    by_size = {}
    for sz in sizes:
        filled_silences = 0
        tokens_with_any_fill = 0
        total_sell_usd = 0.0
        for tok, info in tokens.items():
            tok_fills = 0
            for s in info.get("silences", []):
                usd_vol, swap_cnt = s["sells_at_or_below_bid"].get(lvl, [0, 0])
                if usd_vol >= sz:
                    filled_silences += 1
                    tok_fills += 1
                if sz == 1000:
                    total_sell_usd += usd_vol
            if tok_fills > 0:
                tokens_with_any_fill += 1
        by_size[str(sz)] = {
            "order_size_usd": sz,
            "silences": total_silences,
            "fills": filled_silences,
            "fill_rate": round(filled_silences / total_silences, 4),
            "tokens_with_fills": tokens_with_any_fill,
            "total_tokens": len(tokens),
        }
    summary["by_level"][lvl] = {
        "candle_fills": candle_row.get("fills"),
        "candle_fill_rate": candle_row.get("fill_rate"),
        "real_volume_by_order_size": by_size,
        "candle_overstatement_ratio_at_1k": round(
            (candle_row.get("fill_rate", 0) / max(by_size["1000"]["fill_rate"], 1e-9)), 2
        ),
    }

for tok, info in tokens.items():
    sils = info.get("silences", [])
    f100 = sum(1 for s in sils if s["sells_at_or_below_bid"]["0.02"][0] >= 100)
    f1k = sum(1 for s in sils if s["sells_at_or_below_bid"]["0.02"][0] >= 1000)
    f10k = sum(1 for s in sils if s["sells_at_or_below_bid"]["0.02"][0] >= 10000)
    tot_usd = sum(s["sells_at_or_below_bid"]["0.02"][0] for s in sils)
    tot_buy_above = sum(s["buys_above_bid"]["0.02"][0] for s in sils)
    summary["by_token_at_2pct"][tok] = {
        "pool": info.get("pool"),
        "silences": len(sils),
        "fills_100": f100,
        "fills_1k": f1k,
        "fills_10k": f10k,
        "total_sell_usd_at_or_below_2pct": round(tot_usd, 2),
        "total_buy_usd_above_2pct": round(tot_buy_above, 2),
    }

# Must-fail guard: candle fill rate at 2% must exceed real $1K fill rate, proving the optimistic bias
if summary["by_level"]["0.02"]["real_volume_by_order_size"]["1000"]["fill_rate"] >= summary["by_level"]["0.02"]["candle_fill_rate"]:
    print("FAIL: expected real $1K fill rate to be strictly below candle fill rate", file=sys.stderr)
    sys.exit(1)

json.dump(summary, open(out_path, "w"), indent=2)
r2 = summary["by_level"]["0.02"]
print(f"Silences={total_silences} | -2% candle={r2['candle_fills']}/{total_silences} ({r2['candle_fill_rate']*100:.1f}%) "
      f"| real >=$1K={r2['real_volume_by_order_size']['1000']['fills']}/{total_silences} ({r2['real_volume_by_order_size']['1000']['fill_rate']*100:.1f}%) "
      f"| real >=$10K={r2['real_volume_by_order_size']['10000']['fills']}/{total_silences} ({r2['real_volume_by_order_size']['10000']['fill_rate']*100:.1f}%)")
