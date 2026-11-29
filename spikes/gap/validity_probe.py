"""Spike: Base validity transactions (Cobalt, 2026-09-30) as the trigger for a weekend bid.
1. base_sendRawTransactionValidity must be served by the public sequencer endpoint (malformed params -> -32602, not a filter rejection).
2. Find the storage slot and mask of sqrtPriceX96 in the deepest NVDAc pool, so a storage predicate can say "price <= bid".
Read-only: no key, no transaction sent. Writes spikes/gap/out/validity_probe.json. Exit 1 if either check fails."""
import json, os, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
POOL = "0xF668e21993f0ACd7ab00BB1cFbAeD0df28A3C8EC"
RPCS = ["https://mainnet.base.org", "https://base-rpc.publicnode.com", "https://base.drpc.org", "https://1rpc.io/base"]
def rpc(method, params, url=None):
    err = None
    for i in range(8):
        u = url or RPCS[i % len(RPCS)]
        try:
            req = urllib.request.Request(u, json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode(), {"Content-Type": "application/json", "User-Agent": "validity-probe/1.0"})
            return json.load(urllib.request.urlopen(req, timeout=30))
        except Exception as e:
            err = repr(e)[:120]
        time.sleep(min(0.5 * 2 ** i, 8))
    raise RuntimeError(err)
def main():
    served = rpc("base_sendRawTransactionValidity", ["0x00", []], RPCS[0])
    code = served.get("error", {}).get("code")
    ok_served = code == -32602
    blk = rpc("eth_blockNumber", [])["result"]
    s0 = rpc("eth_call", [{"to": POOL, "data": "0x3850c7bd"}, blk])["result"]
    sqrt = int(s0[2:66], 16)
    slot = None
    for i in range(0, 8):
        w = int(rpc("eth_getStorageAt", [POOL, hex(i), blk])["result"], 16)
        if w & ((1 << 160) - 1) == sqrt:
            slot = i
            break
    out = {"block": int(blk, 16), "pool": POOL, "validity_rpc_error_code": code, "validity_rpc_served": ok_served,
           "sqrtPriceX96": sqrt, "sqrtPriceX96_slot": slot, "mask": "0x" + "f" * 40 if slot is not None else None}
    json.dump(out, open(os.path.join(HERE, "out", "validity_probe.json"), "w"), indent=1)
    print(json.dumps(out))
    raise SystemExit(0 if ok_served and slot is not None else 1)
main()
