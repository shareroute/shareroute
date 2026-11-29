"""Venue facts for Coinbase stock tokens on Base: deepest USDC pool, EIP-1167 implementation, quotes vs Chainlink.
Run: /opt/homebrew/bin/python3.12 -I spikes/venue/venue.py   (writes venue.json, markets.json, quotes.json beside this file)
Every figure is an eth_call at one pinned block. Exit 1 if no market was written."""
import json, os, sys, time, urllib.request

OUT = os.path.dirname(os.path.abspath(__file__))
RPCS = ["https://base-rpc.publicnode.com", "https://base.drpc.org", "https://1rpc.io/base", "https://mainnet.base.org"]
USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"
# Aero Slipstream factory (the pool's own factory(), brief) and the three older Aerodrome CL factories (aerodrome-finance/slipstream README)
FACTORIES = {"aero": "0x9CB220581b91b0C83223012FE69688b92aD07a76",
             "aerodrome-v1": "0x5e7BB104d84c7CB9B682AaC2F3d509f5F406809A",
             "aerodrome-caps": "0xaDe65c38CD4849aDBA595a4323a8C7DdfE89716a",
             "aerodrome-gaugesv3": "0xf8f2eB4940CFE7d13603DDDD87f123820Fc061Ef"}
METAQUOTER = "0x1dDfeC5058180C207F55BB77D95AcDd0d8227868"   # Sourcify-verified "Metaquoter", quotes by pool address
METAROUTER = "0x0fEf9e88A7b76BCDBF451780C6774FE32965Ee98"   # Sourcify-verified "Metarouter", execute(commands, inputs, deadline)
WANT = ["NVDAc", "GOOGLc", "METAc", "TSLAc", "SPCXc", "SNDKc", "AMZNc", "AAPLc", "MSFTc", "MSTRc", "ANTc", "CRCLc", "INTCc"]
AMOUNTS = [1_000, 10_000, 100_000]
MIN_USD = 100_000
SEL = {"balanceOf": "70a08231", "getPool": "28af8d0b", "tickSpacings": "9cbbbe86", "latestRoundData": "feaf968c", "decimals": "313ce567",
       "description": "7284e416", "token0": "0dfe1681", "token1": "d21220a7", "fee": "ddca3f43", "tickSpacing": "d0c93a7c",
       "liquidity": "1a686502", "slot0": "3850c7bd", "factory": "c45a0155", "quote": "0a674142", "FACTORY_REGISTRY": "f1cefec2",
       "factoryRegistry": "3bf0c9fb", "WETH": "ad5c4648", "IS_ROOT": "c001b76d", "execute": "3593564c", "symbol": "95d89b41"}
_rr = [0]

def rpc(method, params):
    last = None
    for i in range(12):
        url = RPCS[_rr[0] % len(RPCS)]
        try:
            req = urllib.request.Request(url, json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode(),
                                         {"Content-Type": "application/json", "User-Agent": "venue-spike/1.0"})
            d = json.load(urllib.request.urlopen(req, timeout=30))
            if "result" in d:
                return d["result"]
            if "error" in d and "revert" in json.dumps(d["error"]).lower() or "execution" in json.dumps(d.get("error")).lower():
                raise RuntimeError("revert " + json.dumps(d["error"])[:160])
            last = json.dumps(d.get("error"))[:160]
        except RuntimeError:
            raise
        except Exception as e:
            last = str(e)[:160]
        _rr[0] += 1
        time.sleep(min(0.5 * 2 ** (i // 2), 6))
    raise ConnectionError("rpc failed: %s" % last)

def w(x, signed=False):
    if isinstance(x, str):
        return x.lower().replace("0x", "").rjust(64, "0")
    return (x % 2 ** 256).to_bytes(32, "big").hex()

class Chain:
    def __init__(self, block):
        self.b = hex(block)
    def call(self, to, name, *args, raw=None):
        data = "0x" + SEL[name] + "".join(w(a) for a in args) if raw is None else raw
        return rpc("eth_call", [{"to": to, "data": data}, self.b])
    def words(self, to, name, *args):
        r = self.call(to, name, *args)[2:]
        return [r[i:i + 64] for i in range(0, len(r), 64)]
    def addr(self, to, name, *args):
        return "0x" + self.words(to, name, *args)[0][24:]
    def uint(self, to, name, *args):
        return int(self.words(to, name, *args)[0], 16)
    def sint(self, to, name, *args):
        v = int(self.words(to, name, *args)[0], 16)
        return v - 2 ** 256 if v >> 255 else v

def sint(h):
    v = int(h, 16)
    return v - 2 ** 256 if v >> 255 else v

def fetch(url):
    return json.load(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "venue-spike/1.0"}), timeout=30))

def token_list(addrs):
    want, found, tok = {a.lower() for a in addrs}, {}, None
    for _ in range(30):
        d = fetch("https://api.coinbase.com/v1/tokenized-stocks" + ("?page_token=" + tok if tok else ""))
        for t in d["tokens"]:
            if t["contract_address"].lower() in want:
                found[t["contract_address"].lower()] = t
        tok = d.get("next_page_token")
        if not tok or len(found) == len(want):
            break
    return found

def clone_impl(code):
    # EIP-1167 minimal proxy: 363d3d373d3d3d363d73 <20 bytes> 5af43d82803e903d91602b57fd5bf3
    c = code[2:].lower()
    pre, post = "363d3d373d3d3d363d73", "5af43d82803e903d91602b57fd5bf3"
    if c.startswith(pre) and c[len(pre) + 40:] == post:
        return "0x" + c[len(pre):len(pre) + 40]
    return None

def rpc_batch(calls):
    body = [{"jsonrpc": "2.0", "id": i, "method": m, "params": p} for i, (m, p) in enumerate(calls)]
    last = None
    for i in range(12):
        url = RPCS[_rr[0] % len(RPCS)]
        try:
            req = urllib.request.Request(url, json.dumps(body).encode(),
                                         {"Content-Type": "application/json", "User-Agent": "venue-spike/1.0"})
            d = json.load(urllib.request.urlopen(req, timeout=30))
            if isinstance(d, list):
                by_id = {x.get("id"): x for x in d if isinstance(x, dict)}
                return [by_id.get(j, {}).get("result") for j in range(len(calls))]
            last = json.dumps(d)[:160]
        except Exception as e:
            last = str(e)[:160]
        _rr[0] += 1
        time.sleep(min(0.3 * 2 ** (i // 2), 4))
    raise ConnectionError("rpc_batch failed: %s" % last)

def main():
    blk = rpc("eth_getBlockByNumber", ["latest", False])
    bn, bts = int(blk["number"], 16), int(blk["timestamp"], 16)
    ch = Chain(bn)
    feeds = fetch("https://api.coinbase.com/v1/tokenized-stocks/nav-feeds")["nav_feeds"]
    meta = token_list([f["contract_address"] for f in feeds])
    ts_list = [sint(x) for x in ch.words(FACTORIES["aero"], "tickSpacings")[2:]]
    out = {"block": bn, "block_time": time.strftime("%Y-%m-%d %H:%MZ", time.gmtime(bts)), "factories": FACTORIES, "tokens": [], "excluded": []}
    markets, quotes = [], {"block": bn, "block_time": out["block_time"], "amounts_usdc": AMOUNTS, "rows": []}
    qfac = ch.addr(METAQUOTER, "factoryRegistry")
    # Batch 1: feed decimals + latestRoundData + all getPool(USDC, tok, ts)
    feed_calls = []
    pool_queries = []
    for f in feeds:
        tok, feed = f["contract_address"], f["nav_feed_address"]
        feed_calls.append(("eth_call", [{"to": feed, "data": "0x" + SEL["decimals"]}, ch.b]))
        feed_calls.append(("eth_call", [{"to": feed, "data": "0x" + SEL["latestRoundData"]}, ch.b]))
        for vname, fac in FACTORIES.items():
            for ts in ts_list:
                pool_queries.append((tok.lower(), vname, fac, ts, ("eth_call", [{"to": fac, "data": "0x" + SEL["getPool"] + w(USDC) + w(tok) + w(ts)}, ch.b])))
    feed_res = rpc_batch(feed_calls)
    all_q_calls = [q[4] for q in pool_queries]
    pool_res = []
    for k in range(0, len(all_q_calls), 120):
        pool_res.extend(rpc_batch(all_q_calls[k:k+120]))
    found_pools = []
    for (tok_l, vname, fac, ts, _), res in zip(pool_queries, pool_res):
        if res and len(res) >= 66:
            p = "0x" + res[2:66][24:]
            if int(p, 16) != 0:
                found_pools.append((tok_l, vname, fac, ts, p))
    # Batch 2: inspect found pools
    p_calls = []
    for (tok_l, vname, fac, ts, p) in found_pools:
        p_calls.extend([
            ("eth_getCode", [p, ch.b]),
            ("eth_call", [{"to": p, "data": "0x" + SEL["token0"]}, ch.b]),
            ("eth_call", [{"to": p, "data": "0x" + SEL["token1"]}, ch.b]),
            ("eth_call", [{"to": USDC, "data": "0x" + SEL["balanceOf"] + w(p)}, ch.b]),
            ("eth_call", [{"to": tok_l, "data": "0x" + SEL["balanceOf"] + w(p)}, ch.b]),
            ("eth_call", [{"to": p, "data": "0x" + SEL["slot0"]}, ch.b]),
            ("eth_call", [{"to": p, "data": "0x" + SEL["fee"]}, ch.b]),
            ("eth_call", [{"to": p, "data": "0x" + SEL["tickSpacing"]}, ch.b]),
            ("eth_call", [{"to": p, "data": "0x" + SEL["liquidity"]}, ch.b]),
        ])
    p_res = []
    for k in range(0, len(p_calls), 120):
        p_res.extend(rpc_batch(p_calls[k:k+120]))
    pools_by_tok = {}
    for idx, (tok_l, vname, fac, ts, p) in enumerate(found_pools):
        code, t0r, t1r, ubr, tbr, s0r, feer, tsr, liqr = p_res[idx*9:(idx+1)*9]
        if not (t0r and t1r and ubr and tbr and s0r and feer and tsr and liqr):
            continue
        pools_by_tok.setdefault(tok_l, []).append((vname, fac, ts, p, code, t0r, t1r, ubr, tbr, s0r, feer, tsr, liqr))

    for fi, f in enumerate(feeds):
        tok, feed = f["contract_address"], f["nav_feed_address"]
        m = meta.get(tok.lower(), {})
        sym, dec = m.get("symbol"), m.get("decimals", 8)
        fd = int(feed_res[fi*2][2:66], 16)
        rd_hex = feed_res[fi*2+1][2:]
        rd = [rd_hex[i:i+64] for i in range(0, len(rd_hex), 64)]
        price, upd = sint(rd[1]) / 10 ** fd, int(rd[3], 16)
        best, cands = None, []
        for (vname, fac, ts, p, code, t0r, t1r, ubr, tbr, s0r, feer, tsr, liqr) in pools_by_tok.get(tok.lower(), []):
            t0, t1 = "0x" + t0r[2:66][24:], "0x" + t1r[2:66][24:]
            ub, tb = int(ubr[2:66], 16), int(tbr[2:66], 16)
            s0 = [s0r[2+i:2+i+64] for i in range(0, len(s0r)-2, 64)]
            c = {"venue": vname, "pool": p, "factory": fac, "token0": t0, "token1": t1, "fee": int(feer[2:66], 16), "tickSpacing": ts,
                 "poolTickSpacing": sint(tsr[2:66]), "liquidity": int(liqr[2:66], 16), "tick": sint(s0[1]),
                 "implementation": clone_impl(code), "usdcBalance": ub / 1e6, "tokenBalance": tb / 10 ** dec,
                 "liquidityUsd": ub / 1e6 + tb / 10 ** dec * price}
            cands.append(c)
            if best is None or c["liquidityUsd"] > best["liquidityUsd"]:
                best = c
        row = {"symbol": sym, "stock": tok, "feed": feed, "feedPrice": price, "feedUpdatedAt": upd, "feedAgeHours": round((bts - upd) / 3600, 2),
               "multiplier": m.get("multiplier"), "decimals": dec, "pools": cands, "deepest": best}
        if best is None or best["liquidityUsd"] < MIN_USD:
            row["excluded"] = {"reason": "deepest USDC pool under %d USD" % MIN_USD, "liquidityUsd": best["liquidityUsd"] if best else 0,
                               "pool": best["pool"] if best else None}
            out["excluded"].append({"symbol": sym, "stock": tok, **row["excluded"]})
        else:
            markets.append({"stock": tok, "symbol": sym, "feed": feed, "pool": best["pool"], "token0": best["token0"], "token1": best["token1"],
                            "fee": best["fee"], "tickSpacing": best["tickSpacing"], "decimals": dec})
        out["tokens"].append(row)
        if sym in WANT and best and best["venue"] == "aero":
            for a in AMOUNTS:
                q = {"symbol": sym, "usdcIn": a, "pool": best["pool"], "feedPrice": price}
                try:
                    r = rpc("eth_call", [{"to": METAQUOTER, "data": "0x" + SEL["quote"] + w(best["pool"]) + w(USDC) + w(a * 10 ** 6) + w(0)}, ch.b])[2:]
                    ao = int(r[:64], 16) / 10 ** dec
                    q.update(tokensOut=ao, paidPerToken=a / ao, pctAboveFeed=round((a / ao / price - 1) * 100, 4),
                             sqrtPriceAfterX96=int(r[64:128], 16), ticksCrossed=int(r[128:192], 16))
                except Exception as e:
                    q["error"] = str(e)[:200]
                quotes["rows"].append(q)
        elif sym in WANT:
            quotes["rows"].append({"symbol": sym, "error": "deepest pool not on the Aero factory the Metaquoter authenticates" if best else "no USDC pool"})
    # router and quoter proof: wired to the same registry, and the router executes (empty batch with mismatched lengths must revert LengthMismatch)
    rr = ch.addr(METAROUTER, "FACTORY_REGISTRY")
    try:
        ch.call(METAROUTER, "execute", raw="0x" + SEL["execute"] + w(96) + w(160) + w(2 ** 40) + w(0) + w(1) + w(0))
        lm = "no revert"
    except RuntimeError as e:
        lm = str(e)
    out["venue"] = {"name": "Aero (Slipstream-style CL, EIP-1167 pools)", "metaquoter": METAQUOTER, "metarouter": METAROUTER, "metaquoterFactoryRegistry": qfac,
                    "metarouterFactoryRegistry": rr, "registriesEqual": qfac.lower() == rr.lower(), "metarouterWETH": ch.addr(METAROUTER, "WETH"),
                    "metarouterIsRoot": bool(ch.uint(METAROUTER, "IS_ROOT")), "metarouterBadBatchRevert": lm}
    json.dump(out, open(os.path.join(OUT, "venue.json"), "w"), indent=1)
    json.dump(markets, open(os.path.join(OUT, "markets.json"), "w"), indent=1)
    json.dump(quotes, open(os.path.join(OUT, "quotes.json"), "w"), indent=1)
    print("block", bn, out["block_time"], "| feeds", len(feeds), "| markets", len(markets), "| excluded", len(out["excluded"]))
    for q in quotes["rows"]:
        print(q["symbol"], q.get("usdcIn"), q.get("pctAboveFeed"), q.get("error", ""))
    print(json.dumps(out["venue"]))
    sys.exit(0 if markets else 1)

main()
