
import json, urllib.request, urllib.error, time, datetime as dt
UA={'User-Agent':'Mozilla/5.0 (Macintosh) research-client/1.0','Content-Type':'application/json','Accept':'application/json'}
def get(u, data=None):
    req = urllib.request.Request(u, data=data, headers=UA)
    try: return json.load(urllib.request.urlopen(req, timeout=40))
    except urllib.error.HTTPError as e: return {'_err': e.code, '_body': e.read()[:500].decode('utf8','replace')}
top = json.load(open('/tmp/sm/top.json'))
feeds = {f['contract_address'].lower(): f['nav_feed_address'] for f in get('https://api.coinbase.com/v1/tokenized-stocks/nav-feeds')['nav_feeds']} if 'nav_feeds' in get('https://api.coinbase.com/v1/tokenized-stocks/nav-feeds') else {}
if not feeds:
    d = get('https://api.coinbase.com/v1/tokenized-stocks/nav-feeds'); k=[x for x in d if isinstance(d[x],list)][0]
    feeds = {f['contract_address'].lower(): f['nav_feed_address'] for f in d[k]}
def call(to, data, block='latest'):
    r = get('https://mainnet.base.org', json.dumps({'jsonrpc':'2.0','id':1,'method':'eth_call','params':[{'to':to,'data':data}, block]}).encode())
    return r.get('result'), r.get('error') or r.get('_err')
bn = int(get('https://mainnet.base.org', json.dumps({'jsonrpc':'2.0','id':1,'method':'eth_blockNumber','params':[]}).encode())['result'],16)
now = time.time()
print('block', bn, 'now', dt.datetime.utcfromtimestamp(now).strftime('%a %Y-%m-%d %H:%MZ'))
print('%-7s %9s %9s %7s %9s %10s %10s %6s' % ('tok','NAVfeed','DEXpx','gap%','feedAge_h','liq$','vol24h$','tx24h'))
pools = {}
for r in top:
    if r[0] <= 0: continue
    sym, addr = r[1], r[4]
    f = feeds.get(addr.lower())
    nav = age = None
    if f:
        res, err = call(f, '0xfeaf968c')
        if res and len(res) >= 2+64*5:
            w = [int(res[2+i*64:2+(i+1)*64],16) for i in range(5)]
            nav = w[1]/1e8; age = (now - w[3])/3600
    d = get('https://api.dexscreener.com/latest/dex/tokens/' + addr)
    ps = [p for p in (d.get('pairs') or []) if p.get('chainId')=='base' and (p.get('liquidity') or {}).get('usd')]
    ps.sort(key=lambda p: -p['liquidity']['usd'])
    if not ps: print(sym, 'no dex pairs', str(d)[:120]); continue
    p = ps[0]; px = float(p['priceUsd']) if p['baseToken']['address'].lower()==addr.lower() else None
    pools[sym] = p['pairAddress']
    liq = sum(q['liquidity']['usd'] for q in ps); vol = sum((q.get('volume') or {}).get('h24',0) for q in ps)
    tx = sum(sum(((q.get('txns') or {}).get('h24') or {}).values()) for q in ps)
    gap = (px/nav-1)*100 if (px and nav) else float('nan')
    print('%-7s %9.2f %9.2f %+7.2f %9.1f %10.0f %10.0f %6d  %s/%s n=%d' % (sym, nav or 0, px or 0, gap, age or -1, liq, vol, tx, p.get('dexId'), p['quoteToken']['symbol'], len(ps)))
    time.sleep(0.25)
# hourly history for the deepest pool of NVDAc and GOOGLc: weekend deviation from Friday close, and Monday gap
for sym in ['NVDAc','GOOGLc','TSLAc']:
    pa = pools.get(sym)
    if not pa: continue
    d = get('https://api.geckoterminal.com/api/v2/networks/base/pools/%s/ohlcv/hour?limit=1000&currency=usd' % pa)
    try: c = sorted(d['data']['attributes']['ohlcv_list'])
    except Exception: print(sym, 'gecko err', str(d)[:200]); continue
    print(sym, 'hourly candles', len(c), dt.datetime.utcfromtimestamp(c[0][0]).strftime('%m-%d'), 'to', dt.datetime.utcfromtimestamp(c[-1][0]).strftime('%m-%d'))
    tot = sum(x[5] for x in c); off = 0
    for x in c:
        t = dt.datetime.utcfromtimestamp(x[0]); wd=t.weekday(); h=t.hour+0.5
        open_ = wd<5 and 14.5 <= h < 21
        if not open_: off += x[5]
    print('   volume while NYSE closed: %.1f%% of $%.0f' % (100*off/tot if tot else 0, tot))
    byt = {x[0]: x for x in c}
    t0 = dt.datetime.utcfromtimestamp(c[0][0])
    d0 = t0.date()
    while d0 <= dt.datetime.utcfromtimestamp(c[-1][0]).date():
        if d0.weekday()==4:
            fri = int(dt.datetime(d0.year,d0.month,d0.day,20,tzinfo=dt.timezone.utc).timestamp())
            mon = fri + 3600*(24*3-20+14)  # Mon 14:00Z candle (covers the 14:30Z open)
            ref = byt.get(fri)
            win = [x for x in c if fri < x[0] < mon]
            m = byt.get(mon) or byt.get(mon+3600)
            if ref and win:
                hi = max(x[2] for x in win); lo = min(x[3] for x in win)
                print('   wk %s refFriClose=%.2f weekend hi %+.2f%% lo %+.2f%% monOpenHour close %s vol$%.0f' % (d0, ref[4], (hi/ref[4]-1)*100, (lo/ref[4]-1)*100, ('%+.2f%%' % ((m[4]/ref[4]-1)*100)) if m else 'n/a', sum(x[5] for x in win)))
        d0 += dt.timedelta(days=1)
    time.sleep(1)
# morpho
addrs = [r[4] for r in top if r[0] > 0]
for q in ['query($a:[String!]){ markets(first:100, where:{chainId_in:[8453], collateralAssetAddress_in:$a}){ items{ uniqueKey lltv collateralAsset{symbol} loanAsset{symbol} oracle{ address type } state{ supplyAssetsUsd borrowAssetsUsd collateralAssetsUsd utilization borrowApy } } } }']:
    r = get('https://api.morpho.org/graphql', json.dumps({'query':q,'variables':{'a':addrs}}).encode())
    if r.get('_err') or r.get('errors'): print('morpho', str(r)[:700]); continue
    items = r['data']['markets']['items']; tb=tc=0
    print('MORPHO stock-collateral markets on Base:', len(items))
    for m in sorted(items, key=lambda m: -((m['state'] or {}).get('collateralAssetsUsd') or 0))[:25]:
        s = m['state'] or {}; tb += s.get('borrowAssetsUsd') or 0; tc += s.get('collateralAssetsUsd') or 0
        print('  %-7s/%-6s lltv=%.3f coll=$%.0f borrow=$%.0f util=%.2f apy=%.3f oracle=%s %s' % (m['collateralAsset']['symbol'], m['loanAsset']['symbol'], int(m['lltv'])/1e18, s.get('collateralAssetsUsd') or 0, s.get('borrowAssetsUsd') or 0, s.get('utilization') or 0, s.get('borrowApy') or 0, (m.get('oracle') or {}).get('type'), (m.get('oracle') or {}).get('address')))
    print('  TOTAL collateral $%.0f borrowed $%.0f' % (tc, tb))
