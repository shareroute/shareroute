"""Aave V4 stock-collateral spoke on Base: reserves, oracle source per stock, liquidation config, and the event history
(Borrow, Supply, Repay, Withdraw, LiquidationCall, SetUserPositionManager, UpdatePositionManager) read with eth_getLogs.
Spoke from the host's own page (base.org/markets/stocks/nvdac lending id aave_v4:0x17905db0...). Writes spikes/core/aave_v4.json.
Exit 1 if no stock reserve was found, so an empty read cannot pass."""
import json, os, subprocess, sys, time, urllib.request
SPOKE = "0x17905db0e4a3514467539956c084180616ae7b8d"
RPCS = ["https://mainnet.base.org", "https://base-rpc.publicnode.com", "https://base.drpc.org", "https://1rpc.io/base"]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "aave_v4.json")
ri = 0
def rpc(method, params, tries=10):
    global ri
    for i in range(tries):
        url = RPCS[ri % len(RPCS)]
        try:
            req = urllib.request.Request(url, json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode(),
                                         {"Content-Type": "application/json", "User-Agent": "aave-v4-read/1.0"})
            r = json.load(urllib.request.urlopen(req, timeout=40))
            if "result" in r:
                return r["result"]
            err = json.dumps(r.get("error"))
            if method == "eth_call" and ("revert" in err.lower() or '"code": 3' in err):
                return {"revert": err[:200]}
        except Exception as e:
            err = repr(e)[:120]
        ri += 1
        time.sleep(min(0.5 * 2 ** i, 10))
    raise RuntimeError("%s failed: %s" % (method, err))
def cast(sig, to, *args):
    p = subprocess.run(["cast", "call", to, sig, *[str(a) for a in args], "--rpc-url", RPCS[0]], capture_output=True, text=True,
                       env={**os.environ, "FOUNDRY_DISABLE_NIGHTLY_WARNING": "1"})
    return p.stdout.strip() if p.returncode == 0 else "ERR " + p.stderr.strip()[-160:]
def topic(sig):
    return subprocess.run(["cast", "sig-event", sig], capture_output=True, text=True, env={**os.environ, "FOUNDRY_DISABLE_NIGHTLY_WARNING": "1"}).stdout.strip()

out = {"spoke": SPOKE, "read_at_block": int(rpc("eth_blockNumber", []), 16)}
out["oracle"] = cast("ORACLE()(address)", SPOKE)
out["liquidation_config"] = cast("getLiquidationConfig()((uint128,uint64,uint16))", SPOKE)
n = int(cast("getReserveCount()(uint256)", SPOKE).split()[0])
syms = {}
try:
    req = urllib.request.Request("https://api.coinbase.com/v1/tokenized-stocks?page_size=500", headers={"User-Agent": "aave-v4-read/1.0"})
    d = json.load(urllib.request.urlopen(req, timeout=40))
    for t in next(v for v in d.values() if isinstance(v, list)):
        syms[t["contract_address"].lower()] = t["symbol"]
except Exception as e:
    out["symbols_error"] = repr(e)[:160]
res = []
for i in range(n):
    raw = cast("getReserve(uint256)((address,address,uint16,uint8,uint24,uint8,uint32))", SPOKE, i)
    parts = raw.strip("()").replace(" ", "").split(",")
    und, hub, dkey = parts[0], parts[1], parts[6].split("[")[0]
    sym = syms.get(und.lower(), cast("symbol()(string)", und).strip('"'))
    row = {"reserveId": i, "underlying": und, "symbol": sym, "hub": hub, "dynamicConfigKey": dkey,
           "config": cast("getReserveConfig(uint256)((uint24,bool,bool,bool,bool))", SPOKE, i),
           "dynamic": cast("getDynamicReserveConfig(uint256,uint32)((uint16,uint32,uint16))", SPOKE, i, dkey),
           "supplied": cast("getReserveSuppliedAssets(uint256)(uint256)", SPOKE, i),
           "debt": cast("getReserveTotalDebt(uint256)(uint256)", SPOKE, i)}
    if not out["oracle"].startswith("ERR"):
        row["price"] = cast("getReservePrice(uint256)(uint256)", out["oracle"], i)
        src = cast("getReserveSource(uint256)(address)", out["oracle"], i)
        row["source"] = src
        if not src.startswith("ERR"):
            row["source_description"] = cast("description()(string)", src)
            row["source_latestRoundData"] = cast("latestRoundData()(uint80,int256,uint256,uint256,uint80)", src)
    res.append(row)
    print(i, sym, row.get("config"), row.get("dynamic"), "price", row.get("price"), "src", row.get("source"), row.get("source_description"), flush=True)
out["reserves"] = res
json.dump(out, open(OUT, "w"), indent=1)

ev = {"Borrow": "Borrow(uint256,address,address,uint256,uint256)", "Supply": "Supply(uint256,address,address,uint256,uint256)",
      "Repay": "Repay(uint256,address,address,uint256,uint256,(int256,int256,uint256))",
      "Withdraw": "Withdraw(uint256,address,address,uint256,uint256)",
      "LiquidationCall": "LiquidationCall(uint256,uint256,address,address,bool,uint256,uint256,(int256,int256,uint256),uint256,uint256,uint256)",
      "SetUserPositionManager": "SetUserPositionManager(address,address,bool)", "UpdatePositionManager": "UpdatePositionManager(address,bool)",
      "SetUsingAsCollateral": "SetUsingAsCollateral(uint256,address,address,bool)"}
t2n = {topic(s): k for k, s in ev.items()}
head = out["read_at_block"]
lo, hi = 0, head
while hi - lo > 1:
    mid = (lo + hi) // 2
    code = rpc("eth_getCode", [SPOKE, hex(mid)])
    lo, hi = (lo, mid) if code not in ("0x", "") else (mid, hi)
start = hi
out["deploy_block"] = start
logs, step, b = [], 9000, start
while b <= head:
    e = min(b + step - 1, head)
    try:
        r = rpc("eth_getLogs", [{"address": SPOKE, "fromBlock": hex(b), "toBlock": hex(e), "topics": [list(t2n)]}], tries=6)
        logs += r
        b = e + 1
        if len(logs) and len(logs) % 500 < len(r):
            print("logs", len(logs), "at block", e, flush=True)
    except RuntimeError:
        step = max(step // 2, 500)
out["events"] = {}
users, borrowers, liqs, pms = set(), set(), [], {}
for l in logs:
    k = t2n.get(l["topics"][0])
    out["events"][k] = out["events"].get(k, 0) + 1
    tp = l["topics"]
    if k in ("Borrow", "Supply", "Repay", "Withdraw", "SetUsingAsCollateral"):
        u = "0x" + tp[3][-40:]
        users.add(u)
        if k == "Borrow":
            borrowers.add(u)
    if k == "LiquidationCall":
        liqs.append({"block": int(l["blockNumber"], 16), "tx": l["transactionHash"], "collateralReserveId": int(tp[1], 16),
                     "debtReserveId": int(tp[2], 16), "user": "0x" + tp[3][-40:]})
    if k in ("SetUserPositionManager", "UpdatePositionManager"):
        pm = "0x" + tp[2 if k == "SetUserPositionManager" else 1][-40:]
        pms.setdefault(pm, {"SetUserPositionManager": 0, "UpdatePositionManager": 0})[k] += 1
out["distinct_users"] = len(users)
out["distinct_borrowers"] = len(borrowers)
out["borrowers"] = sorted(borrowers)
out["liquidations"] = liqs
out["position_managers"] = pms
for q in liqs:
    blk = rpc("eth_getBlockByNumber", [hex(q["block"]), False])
    q["time"] = time.strftime("%a %Y-%m-%d %H:%MZ", time.gmtime(int(blk["timestamp"], 16)))
json.dump(out, open(OUT, "w"), indent=1)
print("deploy", start, "events", out["events"], "users", len(users), "borrowers", len(borrowers), "liquidations", len(liqs))
for q in liqs[:40]:
    print("  LIQ", q["time"], "col", q["collateralReserveId"], "debt", q["debtReserveId"], q["user"], q["tx"])
print("position managers", json.dumps(pms)[:800])
sys.exit(0 if any(str(r["underlying"]).lower().startswith("0xb2") for r in res) else 1)
