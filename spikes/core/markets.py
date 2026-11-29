#!/usr/bin/env python3
"""Find Coinbase stock tokens used as collateral on Morpho Blue (Base). Stdlib + cast only.
Run: python3 markets.py  -> writes markets.json next to this file."""
import json, os, subprocess, urllib.request, urllib.parse, pathlib

RPC = "https://mainnet.base.org"
# Morpho Blue on Base per https://docs.morpho.org/get-started/resources/addresses/ (Base table, row "Morpho")
MORPHO = "0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb"
OUT = pathlib.Path(__file__).with_name("markets.json")
ENV = {**os.environ, "FOUNDRY_DISABLE_NIGHTLY_WARNING": "1"}

def http(url, body=None):
    req = urllib.request.Request(url, data=json.dumps(body).encode() if body else None,
                                 headers={"content-type": "application/json", "user-agent": "spike/1"})
    return json.load(urllib.request.urlopen(req, timeout=60))

def cast(*a):
    r = subprocess.run(["cast", *a, "--rpc-url", RPC], capture_output=True, text=True, env=ENV)
    if r.returncode: raise RuntimeError(r.stderr.strip()[:300])
    return r.stdout.strip()

def call(to, sig, *args, block):
    return [l.split(" [")[0] for l in cast("call", to, sig, *args, "--block", str(block)).splitlines()]

def tokens():
    out, tok = [], ""
    while True:
        j = http("https://api.coinbase.com/v1/tokenized-stocks" + ("?page_token=" + urllib.parse.quote(tok) if tok else ""))
        out += j["tokens"]; tok = j.get("next_page_token")
        if not tok: return out

def morpho_markets(addrs):
    items = []
    for i in range(0, len(addrs), 100):  # API caps the filter at 100 addresses
        q = ("{ markets(first:1000, where:{chainId_in:[8453], collateralAssetAddress_in:%s}) { items { marketId lltv "
             "oracle{address} loanAsset{address symbol decimals} collateralAsset{address symbol decimals} "
             "state{ collateralAssets collateralAssetsUsd borrowAssets borrowAssetsUsd supplyAssetsUsd } } } }") % json.dumps(addrs[i:i+100])
        j = http("https://api.morpho.org/graphql", {"query": q})
        if "errors" in j: raise RuntimeError(j["errors"])
        items += j["data"]["markets"]["items"]
    return items

def main():
    toks = tokens()
    addrs = [t["contract_address"].lower() for t in toks]
    block = int(cast("block-number"))
    api = morpho_markets(addrs)
    block_ts = int(cast("block", str(block), "-f", "timestamp"))
    res = []
    for m in api:
        mid = m["marketId"]
        loan, col, oracle, irm, lltv = call(MORPHO, "idToMarketParams(bytes32)(address,address,address,address,uint256)", mid, block=block)
        # on-chain params must equal what the API says, else the API row is not this market
        assert col.lower() == m["collateralAsset"]["address"].lower() and loan.lower() == m["loanAsset"]["address"].lower(), mid
        assert oracle.lower() == m["oracle"]["address"].lower() and lltv == m["lltv"], mid
        ts, tsh, tb, tbsh, _, _ = call(MORPHO, "market(bytes32)(uint128,uint128,uint128,uint128,uint128,uint128)", mid, block=block)
        ld, cd = m["loanAsset"]["decimals"], m["collateralAsset"]["decimals"]
        try: price, perr = int(call(oracle, "price()(uint256)", block=block)[0]), None
        except RuntimeError as e: price, perr = None, str(e)  # oracle fails closed: custom error, see priceRevert
        feed = feed_age = None
        try:
            feed = call(oracle, "BASE_FEED_1()(address)", block=block)[0]
            feed_age = block_ts - int(call(feed, "latestRoundData()(uint80,int256,uint256,uint256,uint80)", block=block)[3])
        except RuntimeError: pass  # not a ChainlinkOracleV2
        res.append(dict(marketId=mid, collateral=m["collateralAsset"]["symbol"], collateralAddr=col, loan=m["loanAsset"]["symbol"],
            loanAddr=loan, loanDecimals=ld, collateralDecimals=cd, lltv=int(lltv) / 1e18, oracle=oracle,
            oraclePrice=price, oraclePriceLoanPerCollateral=(price / 10 ** (36 + ld - cd) if price else None),
            priceRevert=perr, baseFeed=feed, feedAgeSeconds=feed_age, totalSupplyAssets=int(ts), totalBorrowAssets=int(tb),
            apiCollateralAssets=m["state"]["collateralAssets"], apiCollateralUsd=m["state"]["collateralAssetsUsd"],
            apiBorrowUsd=m["state"]["borrowAssetsUsd"], apiSupplyUsd=m["state"]["supplyAssetsUsd"]))
    # Morpho stores no per-market collateral total, but a B20 token's balanceOf(Morpho) is the sum over every market
    # using it. Assert it equals the API per-market sum, then value it at the oracle price of a market that answers.
    tokens_out = {}
    for addr in {r["collateralAddr"] for r in res}:
        rows = [r for r in res if r["collateralAddr"] == addr]
        bal = int(call(addr, "balanceOf(address)(uint256)", MORPHO, block=block)[0])
        api_sum = sum(r["apiCollateralAssets"] for r in rows)
        px = next((r["oraclePriceLoanPerCollateral"] for r in sorted(rows, key=lambda r: -r["apiCollateralUsd"]) if r["oraclePrice"]), None)
        tokens_out[rows[0]["collateral"]] = dict(addr=addr, morphoBalance=bal, apiSumAcrossMarkets=api_sum, matches=bal == api_sum,
            usdAtOracle=bal / 10 ** rows[0]["collateralDecimals"] * px if px else None)
        assert bal == api_sum, (addr, bal, api_sum)
    for r in res: r["borrowUsd"] = r["totalBorrowAssets"] / 10 ** r["loanDecimals"] if r["loan"] == "USDC" else None
    json.dump(dict(block=block, morpho=MORPHO, tokenCount=len(toks), collateralByToken=tokens_out, markets=res), OUT.open("w"), indent=1)
    for r in sorted(res, key=lambda r: -(r["apiCollateralUsd"] or 0)):
        print(r["marketId"], r["collateral"], r["loan"], r["lltv"], r["oracle"], r["oraclePrice"], r["priceRevert"] and r["priceRevert"][-60:], r["apiCollateralUsd"], r["borrowUsd"], r["feedAgeSeconds"])
    print("block", block, "markets", len(res))

# ---- other venues -------------------------------------------------------------------------------------------
import re
ADDR = re.compile(r"0x[0-9a-fA-F]{40}")
WORD = re.compile(r"0x[0-9a-fA-F]{64}")
MULTICALL3 = "0xcA11bde05977b3631167028862bE2a173976CA11"  # canonical deployment, https://www.multicall3.com/deployments (Base)
AAVE_V3_POOL = "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5"  # api.v3.aave.com markets(chainIds:[8453]) AaveV3Base
MOONWELL_UNITROLLER = "0xfBb21d0380beE3312B33c4353c8936a0F13EF26C"  # moonwell-fi/moonwell-contracts-v2 chains/8453.json UNITROLLER
EULER_FACTORY = "0x7F321498A801A191a93C840750ed637149dDf8D0"  # euler-xyz/euler-interfaces addresses/8453/CoreAddresses.json eVaultFactory
# Aave v4 "Coinbase Stocks" hub and spoke: DefiLlama yield-server aave-v4 adapter, spoke from api.aave.com reserves(hubId)
AAVE_V4_HUB = "0xa4d5947Eb727A052bae69C593FfC84247EC9864E"
AAVE_V4_SPOKE = "0x17905Db0e4A3514467539956c084180616AE7B8D"
AAVE_V4_API_HUBID = "8453::" + AAVE_V4_HUB

def addrs_in(text): return [a.lower() for a in ADDR.findall(text)]

def aave_v3(stock, block):
    lst = addrs_in(cast("call", AAVE_V3_POOL, "getReservesList()(address[])", "--block", str(block)))
    return dict(pool=AAVE_V3_POOL, reserves=len(lst), stockReserves=[a for a in lst if a in stock])

def moonwell(stock, block):
    mk = addrs_in(cast("call", MOONWELL_UNITROLLER, "getAllMarkets()(address[])", "--block", str(block)))
    hits, n_under = [], 0
    for m in mk:
        try: u = call(m, "underlying()(address)", block=block)[0].lower(); n_under += 1
        except RuntimeError: continue  # native-asset market has no underlying()
        if u in stock: hits.append(dict(mToken=m, underlying=u))
    return dict(comptroller=MOONWELL_UNITROLLER, markets=len(mk), withUnderlying=n_under, stockMarkets=hits)

def euler(stock, block):
    n = int(call(EULER_FACTORY, "getProxyListLength()(uint256)", block=block)[0])
    vaults = addrs_in(cast("call", EULER_FACTORY, "getProxyListSlice(uint256,uint256)(address[])", "0", str(n), "--block", str(block)))
    assert len(vaults) == n
    calls = "[" + ",".join("(%s,true,0x38d52e0f)" % v for v in vaults) + "]"  # asset()
    out = cast("call", MULTICALL3, "aggregate3((address,bool,bytes)[])((bool,bytes)[])", calls, "--block", str(block))
    assets = [("0x" + w[-40:]).lower() for w in WORD.findall(out)]
    assert len(assets) == n, (len(assets), n)
    hits = [dict(vault=v, asset=a, totalAssetsRaw=int(call(v, "totalAssets()(uint256)", block=block)[0]),
                 totalBorrowsRaw=int(call(v, "totalBorrows()(uint256)", block=block)[0])) for v, a in zip(vaults, assets) if a in stock]
    return dict(factory=EULER_FACTORY, vaults=n, stockVaults=hits)

def fluid(stock):
    raw = urllib.request.urlopen(urllib.request.Request("https://api.fluid.instadapp.io/v2/8453/vaults", headers={"user-agent": "spike/1"}), timeout=60).read().decode()
    vs = json.loads(raw)
    return dict(source="GET https://api.fluid.instadapp.io/v2/8453/vaults (API only, no on-chain read)", vaults=len(vs),
                stockVaults=sorted(set(addrs_in(raw)) & stock))

def aave_v4(block, stock):
    sp = AAVE_V4_SPOKE
    oracle = call(sp, "ORACLE()(address)", block=block)[0]
    n = int(call(sp, "getReserveCount()(uint256)", block=block)[0])
    block_ts = int(cast("block", str(block), "-f", "timestamp"))
    out = []
    for rid in range(n):
        under, hub, asset_id, dec, risk, flags, key = [x.strip() for x in cast("call", sp, "getReserve(uint256)((address,address,uint16,uint8,uint24,uint8,uint32))", str(rid), "--block", str(block)).strip("()").split(",")]
        assert hub.lower() == AAVE_V4_HUB.lower()
        cf, bonus, fee = [int(x.split()[0]) for x in cast("call", sp, "getDynamicReserveConfig(uint256,uint32)((uint16,uint32,uint16))", str(rid), key.split()[0], "--block", str(block)).strip("()").split(",")]
        supplied = int(call(sp, "getReserveSuppliedAssets(uint256)(uint256)", str(rid), block=block)[0])
        debt = int(call(sp, "getReserveTotalDebt(uint256)(uint256)", str(rid), block=block)[0])
        hub_added = int(call(AAVE_V4_HUB, "getAddedAssets(uint256)(uint256)", asset_id, block=block)[0])
        price = int(re.findall(r"\d+", cast("call", oracle, "getReservesPrices(uint256[])(uint256[])", "[%d]" % rid, "--block", str(block)))[0])
        feed = call(oracle, "getReserveSource(uint256)(address)", str(rid), block=block)[0]
        try: age = block_ts - int(call(feed, "latestRoundData()(uint80,int256,uint256,uint256,uint80)", block=block)[3])
        except RuntimeError: age = None  # source is not a Chainlink aggregator (e.g. a fixed-price stable feed)
        d = int(dec)
        out.append(dict(reserveId=rid, token=under, isStock=under.lower() in stock, decimals=d, collateralFactor=cf / 1e4, maxLiquidationBonus=bonus / 1e4 - 1,
            liquidationFee=fee / 1e4, suppliedRaw=supplied, hubAddedRaw=hub_added, totalDebtRaw=debt, price8=price, priceFeed=feed, feedAgeSeconds=age,
            suppliedUsd=supplied / 10 ** d * price / 1e8, debtUsd=debt / 10 ** d * price / 1e8))
    return dict(hub=AAVE_V4_HUB, spoke=sp, oracle=oracle, reserves=out,
                stockCollateralUsd=sum(r["suppliedUsd"] for r in out if r["isStock"]), debtUsd=sum(r["debtUsd"] for r in out if not r["isStock"]))

def venues():
    stock = {t["contract_address"].lower() for t in tokens()}
    block = int(cast("block-number"))
    res = dict(block=block, aaveV3Base=aave_v3(stock, block), moonwell=moonwell(stock, block), euler=euler(stock, block), fluid=fluid(stock),
               aaveV4Base=aave_v4(block, stock))
    px = {r["token"].lower(): r["price8"] / 1e8 for r in res["aaveV4Base"]["reserves"] if r["isStock"]}  # stock USD price per token, Aave v4 oracle
    for v in res["euler"]["stockVaults"]:
        v["totalAssetsUsdAtAaveV4Price"] = v["totalAssetsRaw"] / 1e8 * px[v["asset"]] if v["asset"] in px else None  # all B20 stock tokens use 8 decimals
    res["euler"]["totalAssetsUsd"] = sum(v["totalAssetsUsdAtAaveV4Price"] or 0 for v in res["euler"]["stockVaults"])
    res["euler"]["totalBorrowsRawSum"] = sum(v["totalBorrowsRaw"] for v in res["euler"]["stockVaults"])
    d = json.loads(OUT.read_text()); d["otherVenues"] = res
    OUT.write_text(json.dumps(d, indent=1))
    print(json.dumps({k: v for k, v in res.items() if k != "aaveV4Base"}, indent=1))
    for r in res["aaveV4Base"]["reserves"]: print(r["reserveId"], r["token"], r["collateralFactor"], round(r["suppliedUsd"]), round(r["debtUsd"]), r["feedAgeSeconds"])
    print("aave v4 stock collateral USD", res["aaveV4Base"]["stockCollateralUsd"], "debt USD", res["aaveV4Base"]["debtUsd"], "block", block)

if __name__ == "__main__":
    import sys
    venues() if sys.argv[1:] == ["venues"] else main()
