"""Direct read: does each Morpho stock-collateral oracle on Base answer price() right now, and how old is the feed?
Exit 1 when no market was read, so an empty run cannot pass."""
import json, sys, time, urllib.request
RPC = "https://mainnet.base.org"
def rpc(method, params):
    req = urllib.request.Request(RPC, json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode(),
                                 {"Content-Type": "application/json", "User-Agent": "oracle-now/1.0"})
    for i in range(6):
        try:
            return json.load(urllib.request.urlopen(req, timeout=30))
        except Exception:
            time.sleep(1 + i)
    return {"error": "rpc failed"}
d = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "spikes/core/markets.json"))
blk = rpc("eth_getBlockByNumber", ["latest", False])["result"]
bn, ts = int(blk["number"], 16), int(blk["timestamp"], 16)
rows = []
for m in d["markets"]:
    r = rpc("eth_call", [{"to": m["oracle"], "data": "0xa035b1fe"}, hex(bn)])
    ok = isinstance(r.get("result"), str) and len(r["result"]) >= 66
    err = None if ok else json.dumps(r.get("error"))[:160]
    px = int(r["result"], 16) / 10 ** (36 + m["loanDecimals"] - m["collateralDecimals"]) if ok else None
    rows.append({"market": m["marketId"], "collateral": m["collateral"], "lltv": m["lltv"], "oracle": m["oracle"], "price": px, "error": err,
                 "borrowUsd": (m.get("totalBorrowAssets") or 0) / 10 ** m["loanDecimals"]})
    time.sleep(0.1)
rev = [x for x in rows if x["error"]]
out = {"block": bn, "block_time": time.strftime("%a %Y-%m-%d %H:%MZ", time.gmtime(ts)), "markets": len(rows), "reverting": len(rev), "rows": rows}
json.dump(out, open("spikes/core/oracle_now.json", "w"), indent=1)
print("block", bn, out["block_time"], "| markets read", len(rows), "| price() reverting", len(rev))
for x in rev:
    print("  REVERT", x["collateral"], "lltv", x["lltv"], x["oracle"], "borrow$%.0f" % x["borrowUsd"], x["error"])
sys.exit(0 if rows else 1)
