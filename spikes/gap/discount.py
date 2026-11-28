"""Weekend discount: inside every Chainlink silence, how far does the Base DEX price fall below the frozen feed price,
and where does the feed reopen? Buying at the DEX low and marking at the reopen print is the edge being tested.
Inputs: spikes/gap/out/base-gaps.json (feed silences), GeckoTerminal hourly candles for the deepest Base pool.
Writes spikes/gap/out/discount.json. Exit 1 when fewer than 10 silences carry DEX candles."""
import json, os, sys, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
def get(u):
    for i in range(5):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "discount/1.0", "Accept": "application/json"}), timeout=40))
        except Exception:
            time.sleep(2 + 3 * i)
    return {}
def ts(s):
    return int(time.mktime(time.strptime(s, "%Y-%m-%dT%H:%M:%SZ"))) - time.timezone
def deepest_pool(token):
    d = get("https://api.dexscreener.com/latest/dex/tokens/" + token)
    ps = [p for p in d.get("pairs") or [] if p.get("chainId") == "base" and p["quoteToken"]["symbol"] in ("USDC", "USDbC")
          and p["baseToken"]["address"].lower() == token.lower() and not str(p["pairAddress"]).startswith("0x") is False]
    ps = [p for p in ps if len(p["pairAddress"]) == 42]
    ps.sort(key=lambda p: -(p.get("liquidity") or {}).get("usd", 0))
    return ps[0]["pairAddress"] if ps else None
def candles(pool):
    out, before = {}, None
    for _ in range(4):
        u = "https://api.geckoterminal.com/api/v2/networks/base/pools/%s/ohlcv/hour?limit=1000&currency=usd&token=base" % pool
        if before:
            u += "&before_timestamp=%d" % before
        d = get(u)
        rows = ((d.get("data") or {}).get("attributes") or {}).get("ohlcv_list") or []
        if not rows:
            break
        for r in rows:
            out[r[0]] = r
        before = min(r[0] for r in rows)
        time.sleep(2.2)
    return [out[k] for k in sorted(out)]
def analyse(tok, cs):
    rows = []
    for g in tok["gaps"]:
        a, b = ts(g["close"]), ts(g["open"])
        win = [c for c in cs if a + 3600 <= c[0] and c[0] + 3600 <= b]
        if len(win) < 6:
            continue
        lo = min(c[3] for c in win); hi = max(c[2] for c in win); vol = sum(c[5] for c in win)
        cp, op = g["close_price"], g["open_price"]
        rows.append({"close": g["close"], "open": g["open"], "hours": g["hours"], "weekend": g["weekend"], "feed_close": cp, "feed_open": op,
                     "reopen_move_pct": round(100 * (op / cp - 1), 3), "dex_low_pct": round(100 * (lo / cp - 1), 3),
                     "dex_high_pct": round(100 * (hi / cp - 1), 3), "buy_low_mark_reopen_pct": round(100 * (op / lo - 1), 3),
                     "sell_high_mark_reopen_pct": round(100 * (hi / op - 1), 3), "dex_volume_usd": round(vol)})
    return rows
def main():
    src = json.load(open(os.path.join(HERE, "out", "base-gaps.json")))
    res = {"read_at": time.strftime("%Y-%m-%dT%H:%MZ", time.gmtime()), "tokens": {}}
    for tok in src["tokens"]:
        pool = deepest_pool(tok["token"])
        if not pool:
            res["tokens"][tok["symbol"]] = {"error": "no USDC pool"}
            continue
        cs = candles(pool)
        rows = analyse(tok, cs)
        bl = [r["buy_low_mark_reopen_pct"] for r in rows]
        res["tokens"][tok["symbol"]] = {"pool": pool, "candles": len(cs), "first_candle": cs[0][0] if cs else None, "silences": rows,
                                        "n": len(rows), "buy_low_mean_pct": round(sum(bl) / len(bl), 3) if bl else None,
                                        "buy_low_positive": sum(1 for x in bl if x > 0)}
        t = res["tokens"][tok["symbol"]]
        print("%-7s pool=%s candles=%d silences_with_dex=%d buy-the-low mean=%s%% positive=%s/%d worst_dex_low=%s%%" % (
            tok["symbol"], pool[:10], len(cs), len(rows), t["buy_low_mean_pct"], t["buy_low_positive"], len(rows),
            min((r["dex_low_pct"] for r in rows), default=None)), flush=True)
        json.dump(res, open(os.path.join(HERE, "out", "discount.json"), "w"), indent=1)
    n = sum(v.get("n", 0) for v in res["tokens"].values())
    print("silences with DEX candles:", n)
    sys.exit(0 if n >= 10 else 1)
if __name__ == "__main__":
    main()
