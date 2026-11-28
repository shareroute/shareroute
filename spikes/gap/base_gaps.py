"""Chainlink silence gaps of every Coinbase stock token NAV feed on Base (8453).

Reuses Uptick's gap math and LLTV rule (uptick/keeper/collateral/weekend_gaps.py). The round reader is its own: it walks
back from the latest round, rotates public RPCs, and raises when a round stays unreadable. Uptick's reader read an
errored batch item as the end of a phase, which on Base's rate-limited public RPC cut every feed to its first ~60 rounds.
Feed list comes from the Coinbase Tokenized Stocks API.
Usage: python3 -I spikes/gap/base_gaps.py [--selftest] [SYMBOL ...]
Output: spikes/gap/out/base-gaps.json, rewritten after every feed so a partial run is still usable.
"""
import json
import os
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "uptick", "keeper", "collateral"))
import weekend_gaps as wg  # noqa: E402

wg.SHARE_ELASTICITY = 1.0  # plain token collateral, not a vault share
RPCS = [u for u in os.environ.get("BASE_RPC", "").split(",") if u] + [
    "https://mainnet.base.org", "https://base-rpc.publicnode.com", "https://base.drpc.org", "https://1rpc.io/base"]
RI = 0
B = 20
PAUSE = 0.12
MASK = (1 << 64) - 1
OUT = os.path.join(HERE, "out", "base-gaps.json")
API = "https://api.coinbase.com/v1/tokenized-stocks"
ORDER = ["NVDAc", "GOOGLc", "METAc", "SPCXc", "TSLAc", "AAPLc", "AMZNc", "MSFTc"]


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "base-gaps/1.0"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.load(r)


def feeds():
    toks, page = [], None
    while True:
        d = get(API + "?page_size=500" + ("&page_token=" + page if page else ""))
        toks += next(v for v in d.values() if isinstance(v, list))
        page = d.get("next_page_token")
        if not page:
            break
    sym = {t["contract_address"].lower(): t["symbol"] for t in toks}
    nf = get(API + "/nav-feeds")
    rows = [(sym.get(f["contract_address"].lower(), f["contract_address"]), f["contract_address"], f["nav_feed_address"])
            for f in next(v for v in nf.values() if isinstance(v, list))]
    rows.sort(key=lambda r: (ORDER.index(r[0]) if r[0] in ORDER else len(ORDER), r[0]))
    return rows


def rpc_batch(reqs):
    """One JSON-RPC batch, answered in full by one endpoint, or the next endpoint is tried."""
    global RI
    for attempt in range(12):
        url = RPCS[RI % len(RPCS)]
        try:
            req = urllib.request.Request(url, json.dumps(reqs).encode(),
                                         {"Content-Type": "application/json", "User-Agent": "base-gaps/1.0"})
            with urllib.request.urlopen(req, timeout=40) as r:
                out = json.load(r)
            if isinstance(out, list) and len(out) == len(reqs):
                return sorted(out, key=lambda x: x.get("id", 0))
        except Exception:
            pass
        RI += 1
        time.sleep(min(0.4 * 2 ** attempt, 15))
    raise RuntimeError("every RPC failed for a batch")


def call_req(i, feed, data):
    return {"jsonrpc": "2.0", "id": i, "method": "eth_call", "params": [{"to": feed, "data": data}, "latest"]}


def read_ids(feed, ids, batch):
    """{round id: (answer, updatedAt) or None when the round does not exist}. A round that stays unreadable raises:
    an RPC error is never read as the end of the data."""
    todo, got = list(ids), {}
    for attempt in range(10):
        if not todo:
            break
        res = batch([call_req(i, feed, wg.call_data("0x9a6fc8f5", rid)) for i, rid in enumerate(todo)])
        nxt = []
        for rid, r in zip(todo, res):
            h, err = r.get("result"), r.get("error") or {}
            if isinstance(h, str) and len(h) >= 2 + 64 * 5:
                w = wg.words(h)
                got[rid] = (wg.signed(w[1]), w[3]) if w[3] else None
            elif err.get("code") == 3 or "revert" in json.dumps(err).lower():
                got[rid] = None
            else:
                nxt.append(rid)
        todo = nxt
        if todo:
            time.sleep(min(0.5 * 2 ** attempt, 15) if batch is rpc_batch else 0)
    if todo:
        raise RuntimeError("%d rounds unreadable after retries, first id %d" % (len(todo), todo[0]))
    return got


def phase_top(feed, phase, batch):
    def exists(n):
        rid = (phase << 64) | n
        return read_ids(feed, [rid], batch)[rid] is not None
    if not exists(1):
        return 0
    lo, hi = 1, 2
    while exists(hi):
        lo, hi = hi, hi * 2
    while hi - lo > 1:
        mid = (lo + hi) // 2
        lo, hi = (mid, hi) if exists(mid) else (lo, mid)
    return lo


def fetch(feed, since=0, batch=rpc_batch):
    """Every (roundId, answer, updatedAt) back to since, newest phase first, walking down from the latest round."""
    head = batch([call_req(0, feed, "0xfeaf968c"), call_req(1, feed, "0x313ce567")])
    latest_id, dec = wg.words(head[0]["result"])[0], wg.words(head[1]["result"])[0]
    phase, top, rounds = latest_id >> 64, latest_id & MASK, []
    while True:
        a, done = top, False
        while a >= 1 and not done:
            ids = [(phase << 64) | x for x in range(a, max(a - B, 0), -1)]
            got = read_ids(feed, ids, batch)
            for rid in ids:
                v = got[rid]
                if v is None:
                    continue
                if v[1] < since:
                    done = True
                    break
                rounds.append([rid, v[0], v[1]])
            a -= B
            if batch is rpc_batch:
                time.sleep(PAUSE)
        if done or phase <= 1:
            break
        phase -= 1
        top = phase_top(feed, phase, batch)
        if top == 0:
            break
    return dec, rounds


def intervals(rs):
    """How the feed prints: the spread of the time between prints, and the share of wall time inside long silences."""
    dts = sorted(b[2] - a[2] for a, b in zip(rs, rs[1:]))
    if not dts:
        return {}
    span = rs[-1][2] - rs[0][2]
    q = lambda p: dts[min(len(dts) - 1, int(p * len(dts)))]
    return {"prints": len(rs), "p50_s": q(0.5), "p95_s": q(0.95), "max_h": round(dts[-1] / 3600, 2),
            "share_of_time_in_silences_2h_plus": round(sum(d for d in dts if d >= 7200) / span, 4) if span else None,
            "share_of_time_in_silences_12h_plus": round(sum(d for d in dts if d >= wg.GAP_S) / span, 4) if span else None}


def selftest():
    wg.selftest()  # Uptick's own: one 52 h silence with a 10% fall gives worst 10.0 and max LLTV 85.0
    h = 3600
    dense = [[i, 100 * 10**8 + i, 1_790_000_000 + i * h] for i in range(200)]  # hourly prints, no silence
    rs, rescaled = wg.clean(dense)
    row = wg.summarise("DENSE", 8, rs, rescaled, True)
    assert row["closed_gaps"] == 0 and row["worst_fall_pct"] == 0, row["closed_gaps"]
    gapped = dense[:100] + [[1000 + i, 80 * 10**8, dense[99][2] + 60 * h + i * h] for i in range(5)]  # 60 h silence, -20%
    rs, rescaled = wg.clean(gapped)
    row = wg.summarise("GAPPED", 8, rs, rescaled, True)
    assert row["closed_gaps"] == 1 and abs(row["worst_fall_pct"] - 20.0) < 0.01, (row["closed_gaps"], row["worst_fall_pct"])
    assert abs(row["max_lltv_pct"] - 75.0) < 0.01, row["max_lltv_pct"]
    iv = intervals(rs)
    assert iv["share_of_time_in_silences_12h_plus"] > 0.2, iv
    # the reader: 130 rounds in phase 2, 7 in phase 1. An endpoint that rate-limits every other batch must still
    # yield all 137; an endpoint that only ever rate-limits must raise, never return a short list.
    table = {(2 << 64) | i: (100 * 10**8 + i, 1_790_000_000 + i * h) for i in range(1, 131)}
    table.update({(1 << 64) | i: (90 * 10**8 + i, 1_780_000_000 + i * h) for i in range(1, 8)})
    word = lambda x: hex(x)[2:].rjust(64, "0")
    state = {"n": 0}

    def answer(q):
        data = q["params"][0]["data"]
        if data == "0xfeaf968c":
            rid = (2 << 64) | 130
            return {"id": q["id"], "result": "0x" + word(rid) + word(table[rid][0]) + word(0) + word(table[rid][1]) + word(rid)}
        if data == "0x313ce567":
            return {"id": q["id"], "result": "0x" + word(8)}
        rid = int(data[10:], 16)
        ans, ts = table.get(rid, (0, 0))
        return {"id": q["id"], "result": "0x" + word(rid) + word(ans) + word(0) + word(ts) + word(rid)}

    def flaky(reqs):
        state["n"] += 1
        if state["n"] % 2 == 0:
            return [{"id": q["id"], "error": {"code": -32016, "message": "over rate limit"}} for q in reqs]
        return [answer(q) for q in reqs]

    def dead(reqs):
        return [answer(q) if q["params"][0]["data"] in ("0xfeaf968c", "0x313ce567")
                else {"id": q["id"], "error": {"code": -32016, "message": "over rate limit"}} for q in reqs]

    dec, got = fetch("0x" + "00" * 20, batch=flaky)
    assert dec == 8 and len(got) == 137, len(got)
    try:
        fetch("0x" + "00" * 20, batch=dead)
    except RuntimeError as e:
        assert "unreadable" in str(e), e
    else:
        raise AssertionError("a rate-limited endpoint returned a short list instead of raising")
    print("base_gaps selftest ok")


def main():
    if "--selftest" in sys.argv:
        return selftest()
    want = [a for a in sys.argv[1:] if not a.startswith("-")]
    out = {"chain_id": 8453, "rpcs": RPCS, "read_at": wg.iso(int(time.time())), "gap_threshold_h": wg.GAP_S // 3600,
           "max_lltv_rule": "1 - worst adverse gap - %d pt buffer" % int(wg.BUFFER * 100), "tokens": [], "errors": []}
    for sym, token, feed in feeds():
        if want and sym not in want:
            continue
        try:
            dec, rounds = fetch(feed)
            rs, rescaled = wg.clean(rounds)
            row = wg.summarise(sym, dec, rs, rescaled, True)
            row.update({"token": token, "feed": feed, "intervals": intervals(rs)})
            out["tokens"].append(row)
            w = row["worst_gap_fall"]
            print("%-7s rounds=%5d days=%6s gaps=%3d weekend=%3d worst=%6.2f%% (%s -> %s) longest=%6.2fh maxLLTV=%6.2f%% p50=%ss frozen12h=%s" % (
                sym, row["rounds"], row["days"], row["closed_gaps"], row["weekend_gaps"], row["worst_fall_pct"],
                w["close"] if w else "-", w["open"] if w else "-", row["longest_gap_h"], row["max_lltv_pct"],
                row["intervals"].get("p50_s"), row["intervals"].get("share_of_time_in_silences_12h_plus")), flush=True)
        except Exception as e:  # recorded, never invented around
            out["errors"].append({"symbol": sym, "feed": feed, "error": repr(e)[:300]})
            print("%-7s ERROR %r" % (sym, repr(e)[:200]), flush=True)
        json.dump(out, open(OUT, "w"), indent=1)


if __name__ == "__main__":
    main()
