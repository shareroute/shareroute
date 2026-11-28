"""Standing weekend bid: while a Chainlink feed is silent, hold a bid at frozen price x (1 - k). It fills when the Base DEX
hourly low reaches bid - buffer. The filled stock is marked at the reopen print, minus a round-trip cost. Unfilled bids
cost nothing: the buyer buys at the reopen as they would have anyway. Input spikes/gap/out/discount.json.
Exit 1 if no silence was tested, or if no bid level records a single loss: then the loss path is broken or the sample
cannot show the tail, and the saving figure cannot be trusted. Negative cases are printed one by one."""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
COST = 0.0015   # 0.15%: pool fee plus impact on a 10K order, conservative vs base.org "Impact on $10K"
BUFFER = 0.0025 # the hourly low must pass the bid by 0.25% to count as a fill, since a wick may not hold size
def run(d, ks):
    out = {}
    for k in ks:
        fills, wins, losses, pnl, n, worst = 0, 0, 0, [], 0, None
        neg = []
        for sym, t in d["tokens"].items():
            for s in t.get("silences") or []:
                n += 1
                low = s["dex_low_pct"] / 100
                if low > -(k + BUFFER):
                    continue
                fills += 1
                r = (1 + s["reopen_move_pct"] / 100) / (1 - k) - 1 - COST
                pnl.append(r)
                if r > 0:
                    wins += 1
                else:
                    losses += 1
                    neg.append("%s %s reopen %+.2f%% bid -%.1f%% -> %+.2f%%" % (sym, s["close"][:16], s["reopen_move_pct"], 100 * k, 100 * r))
                worst = r if worst is None else min(worst, r)
        out[k] = {"silences": n, "fills": fills, "fill_rate": round(fills / n, 3) if n else 0, "wins": wins, "losses": losses,
                  "mean_saving_pct_per_fill": round(100 * sum(pnl) / len(pnl), 3) if pnl else None,
                  "worst_fill_pct": round(100 * worst, 3) if worst is not None else None,
                  "expected_saving_pct_per_silence": round(100 * sum(pnl) / n, 3) if n else None, "negative_cases": neg}
    return out
def main():
    d = json.load(open(os.path.join(HERE, "out", "discount.json")))
    res = run(d, [0.005, 0.01, 0.015, 0.02, 0.03, 0.04])
    json.dump(res, open(os.path.join(HERE, "out", "bid_backtest.json"), "w"), indent=1)
    toks = ", ".join("%s(%d)" % (s, t.get("n", 0)) for s, t in d["tokens"].items())
    print("tokens:", toks, "| cost %.2f%% buffer %.2f%%" % (100 * COST, 100 * BUFFER))
    for k, r in res.items():
        print("bid -%.1f%%: fills %d/%d (%.0f%%) wins %d losses %d | saving per fill %s%% | worst %s%% | per silence %s%%" % (
            100 * k, r["fills"], r["silences"], 100 * r["fill_rate"], r["wins"], r["losses"], r["mean_saving_pct_per_fill"],
            r["worst_fill_pct"], r["expected_saving_pct_per_silence"]))
        for x in r["negative_cases"]:
            print("     LOSS", x)
        if r["fills"] >= 10 and r["losses"] == 0:
            print("     NOTE: %d fills and no loss at this level; the sample does not bound its loss tail" % r["fills"])
    if not any(r["silences"] for r in res.values()):
        sys.exit(1)
    if not any(r["losses"] for r in res.values()):
        print("FAIL: no bid level recorded a loss")
        sys.exit(1)
if __name__ == "__main__":
    main()
