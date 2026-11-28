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

if __name__ == "__main__": main()
