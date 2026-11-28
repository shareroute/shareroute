"""Replay every swap on the deepest USDC pool of each stock token inside every Chainlink silence (spikes/gap/out/discount.json).
For a bid at frozen price x (1 - k): sell flow that executed at or below the bid is volume the bid would have taken (upper
bound), and buys that paid above the bid are buyers who would have saved. Top weekend buyers are resolved to tx.from.
Writes spikes/gap/out/fills.json. Exit 1 if no swap was read."""
import json, os, sys, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
SWAP = "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67"
RPCS = ["https://base-rpc.publicnode.com", "https://base.drpc.org", "https://1rpc.io/base", "https://mainnet.base.org"]
KS = [0.01, 0.015, 0.02, 0.03]
ri = 0
def rpc(method, params, tries=8):
    global ri
    err = None
    for i in range(tries):
        url = RPCS[ri % len(RPCS)]
        try:
            req = urllib.request.Request(url, json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode(),
                                         {"Content-Type": "application/json", "User-Agent": "fills/1.0"})
            r = json.load(urllib.request.urlopen(req, timeout=40))
            if "result" in r:
                return r["result"]
            err = json.dumps(r.get("error"))[:160]
        except Exception as e:
            err = repr(e)[:160]
        ri += 1
        time.sleep(min(0.5 * 2 ** i, 10))
    raise RuntimeError("%s failed: %s" % (method, err))
def ts(s):
    return int(time.mktime(time.strptime(s, "%Y-%m-%dT%H:%M:%SZ"))) - time.timezone
def s32(h):
    x = int(h, 16)
    return x - (1 << 256) if x >> 255 else x
def block_at(t, hn, ht, cache={}):
    """First block with timestamp >= t, by interpolation then bisection. Block time on Base is not constant."""
    if t in cache:
        return cache[t]
    lo, lt, hi, htt = 1, int(rpc("eth_getBlockByNumber", [hex(1), False])["timestamp"], 16), hn, ht
    for _ in range(60):
        if hi - lo <= 1:
            break
        g = lo + int((t - lt) * (hi - lo) / max(htt - lt, 1))
        g = min(max(g, lo + 1), hi - 1)
        gt = int(rpc("eth_getBlockByNumber", [hex(g), False])["timestamp"], 16)
        if gt < t:
            lo, lt = g, gt
        else:
            hi, htt = g, gt
        if hi - lo > 8:  # mix in a bisection step so a skewed segment cannot stall the search
            m = (lo + hi) // 2
            mt = int(rpc("eth_getBlockByNumber", [hex(m), False])["timestamp"], 16)
            if mt < t:
                lo, lt = m, mt
            else:
                hi, htt = m, mt
    cache[t] = hi
    return hi
def logs(pool, a, b):
    out, step, x = [], 9000, a
    while x <= b:
        e = min(x + step - 1, b)
        try:
            out += rpc("eth_getLogs", [{"address": pool, "fromBlock": hex(x), "toBlock": hex(e), "topics": [SWAP]}], tries=5)
            x = e + 1
        except RuntimeError:
            if step <= 500:
                raise
            step //= 2
    return out
def main():
    d = json.load(open(os.path.join(HERE, "out", "discount.json")))
    head = rpc("eth_getBlockByNumber", ["latest", False])
    hn, ht = int(head["number"], 16), int(head["timestamp"], 16)
    blk = lambda t: block_at(t, hn, ht)
    res, buyers_all = {"tokens": {}, "ks": KS}, {}
    for sym, t in d["tokens"].items():
        pool = t.get("pool")
        if not pool:
            continue
        p0 = rpc("eth_call", [{"to": pool, "data": "0x0dfe1681"}, "latest"])  # token0()
        usdc_is_0 = p0[-40:].lower() == "833589fcd6edb6e08f4c7c32d4f71b54bda02913"
        dec = int(rpc("eth_call", [{"to": "0x" + (rpc("eth_call", [{"to": pool, "data": "0xd21220a7"}, "latest"]) if usdc_is_0 else p0)[-40:], "data": "0x313ce567"}, "latest"]), 16)
        rows = []
        for s in t.get("silences") or []:
            a, b = blk(ts(s["close"])), blk(ts(s["open"]))
            at = int(rpc("eth_getBlockByNumber", [hex(a), False])["timestamp"], 16)
            assert abs(at - ts(s["close"])) < 120, ("block search off", a, at, s["close"])
            ev = logs(pool, a, b)
            sells = {k: [0.0, 0] for k in KS}
            over = {k: [0.0, 0] for k in KS}
            bvol = sv = 0.0
            for l in ev:
                w = l["data"][2:]
                a0, a1 = s32(w[0:64]), s32(w[64:128])
                usdc, stock = (a0, a1) if usdc_is_0 else (a1, a0)
                if stock == 0 or usdc == 0:
                    continue
                px = abs(usdc) / 1e6 / (abs(stock) / 10 ** dec)
                usd = abs(usdc) / 1e6
                if stock > 0:  # stock into the pool: a sale
                    sv += usd
                    for k in KS:
                        if px <= s["feed_close"] * (1 - k):
                            sells[k][0] += usd; sells[k][1] += 1
                else:  # stock out of the pool: a purchase
                    bvol += usd
                    for k in KS:
                        if px > s["feed_close"] * (1 - k):
                            over[k][0] += usd; over[k][1] += 1
                    if px > s["feed_close"] * (1 - 0.02):
                        buyers_all.setdefault(l["transactionHash"], [sym, usd, px, s["feed_close"], s["close"]])
            rows.append({"close": s["close"], "open": s["open"], "swaps": len(ev), "buy_usd": round(bvol), "sell_usd": round(sv),
                         "sells_at_or_below_bid": {str(k): [round(v[0]), v[1]] for k, v in sells.items()},
                         "buys_above_bid": {str(k): [round(v[0]), v[1]] for k, v in over.items()}})
            print("%-7s %s %5d swaps buy$%-9d sell$%-9d | sells<=bid-2%%: $%d in %d | buys>bid-2%%: $%d in %d" % (
                sym, s["close"][5:16], len(ev), bvol, sv, sells[0.02][0], sells[0.02][1], over[0.02][0], over[0.02][1]), flush=True)
        res["tokens"][sym] = {"pool": pool, "silences": rows}
        json.dump(res, open(os.path.join(HERE, "out", "fills.json"), "w"), indent=1)
    top = sorted(buyers_all.items(), key=lambda kv: -kv[1][1])[:400]
    who = {}
    for h, (sym, usd, px, close, when) in top:
        try:
            tx = rpc("eth_getTransactionByHash", [h])
            f = tx["from"]
        except RuntimeError:
            continue
        w = who.setdefault(f, {"usd": 0.0, "txs": 0, "tokens": set(), "silences": set(), "overpaid_vs_bid2_usd": 0.0})
        w["usd"] += usd; w["txs"] += 1; w["tokens"].add(sym); w["silences"].add(when[:10])
        w["overpaid_vs_bid2_usd"] += usd * (1 - close * 0.98 / px)
        time.sleep(0.05)
    ranked = sorted(who.items(), key=lambda kv: -kv[1]["usd"])
    res["weekend_buyers"] = [{"from": f, "usd": round(v["usd"]), "txs": v["txs"], "tokens": sorted(v["tokens"]), "silences": len(v["silences"]),
                              "would_have_saved_usd_at_bid2": round(v["overpaid_vs_bid2_usd"], 2)} for f, v in ranked[:60]]
    res["weekend_buyers_distinct"] = len(who)
    json.dump(res, open(os.path.join(HERE, "out", "fills.json"), "w"), indent=1)
    print("distinct weekend buyers (top 400 buy txs above bid-2%%): %d" % len(who))
    for r in res["weekend_buyers"][:15]:
        print("  ", r)
    sys.exit(0 if any(x["swaps"] for t in res["tokens"].values() for x in t["silences"]) else 1)
if __name__ == "__main__":
    main()
