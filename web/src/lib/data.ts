import { marketState } from "./market.ts";
import { RPCS } from "./rpc.ts";
import { basisPct, poolPrice } from "./price.ts";
import { readLive } from "./readLive.ts";
import type { BacktestRow, Desk, Row, Silence } from "./types.ts";
import backtest from "../../data/bid_backtest.json" with { type: "json" };
import discount from "../../data/discount.json" with { type: "json" };
import fillsRecomputed from "../../data/fills_recomputed.json" with { type: "json" };
import venueData from "../../data/venue.json" with { type: "json" };
import aaveData from "../../data/aave_v4.json" with { type: "json" };
import snapshot from "../../data/quotes_63743848.json" with { type: "json" };

const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Call = { to: string; data: string };

async function ethCalls(calls: Call[]): Promise<{ results: (string | null)[]; block: number }> {
  const body = [
    ...calls.map((c, i) => ({ jsonrpc: "2.0", id: i, method: "eth_call", params: [{ to: c.to, data: c.data }, "latest"] })),
    { jsonrpc: "2.0", id: "bn", method: "eth_blockNumber", params: [] },
  ];
  let last = "no endpoint tried";
  for (let attempt = 0; attempt < RPCS.length * 3; attempt++) {
    const url = RPCS[attempt % RPCS.length];
    try {
      const res = await fetch(url, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify(body), next: { revalidate: 10 }, signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) throw new Error(`${url} HTTP ${res.status}`);
      const out = await res.json();
      if (!Array.isArray(out)) throw new Error(`${url} ${JSON.stringify(out).slice(0, 120)}`);
      const byId = new Map(out.map((o: { id: number | string }) => [o.id, o]));
      const bn = byId.get("bn") as { result?: string } | undefined;
      if (!bn?.result) throw new Error(`${url} batch missing block number`);
      const results = calls.map((_, i) => {
        const o = byId.get(i) as { result?: string; error?: { code: number } } | undefined;
        if (!o) throw new Error(`${url} batch dropped call ${i}`);
        if (o.error && (o.error.code === 429 || o.error.code === -32005)) throw new Error(`${url} rate limited`);
        return o.result && o.result !== "0x" ? o.result : null;
      });
      return { results, block: parseInt(bn.result, 16) };
    } catch (e) {
      last = String(e);
      await sleep(250 * 2 ** Math.floor(attempt / RPCS.length));
    }
  }
  throw new Error("all Base RPCs failed: " + last);
}

const word = (hex: string, i: number) => hex.slice(2 + i * 64, 2 + (i + 1) * 64);
const signed = (w: string) => BigInt.asIntN(256, BigInt("0x" + w));

type Pair = { pairAddress: string; dexId: string; priceUsd?: string; liquidity?: { usd?: number }; baseToken: { address: string }; quoteToken: { address: string } };

let cached: { at: number; desk: Promise<Desk> } | null = null;

/** One chain snapshot shared by every page for a few seconds; the browser then reads live. */
export function getDesk(): Promise<Desk> {
  if (!cached || Date.now() - cached.at > 12_000) {
    const desk = readDesk();
    cached = { at: Date.now(), desk };
    desk.catch(() => { cached = null; });
  }
  return cached.desk;
}

type CorporateAction = { contract_address: string; description: string; status: string; announced_at: string; applied_at?: string };

async function readCorporateActions(): Promise<CorporateAction[]> {
  try {
    const res = await fetch("https://api.coinbase.com/v1/tokenized-stocks/corporate-actions", { next: { revalidate: 300 } });
    const j = (await res.json()) as { corporate_actions?: CorporateAction[] };
    return j.corporate_actions ?? [];
  } catch {
    return [];
  }
}

async function readDesk(): Promise<Desk> {
  const feedList = await fetch("https://api.coinbase.com/v1/tokenized-stocks/nav-feeds", { next: { revalidate: 300 } }).then((r) => r.json());
  const feeds: { contract_address: string; nav_feed_address: string }[] = feedList.nav_feeds;
  const meta = new Map<string, { symbol: string; decimals: number; multiplier?: string | number }>();
  let pageToken: string | undefined;
  for (let page = 0; page < 12 && feeds.some((f) => !meta.has(f.contract_address.toLowerCase())); page++) {
    const u = "https://api.coinbase.com/v1/tokenized-stocks" + (pageToken ? `?page_token=${encodeURIComponent(pageToken)}` : "");
    const j = await fetch(u, { next: { revalidate: 300 } }).then((r) => r.json());
    for (const t of j.tokens as { contract_address: string; symbol: string; decimals: number; multiplier?: string | number }[]) {
      meta.set(t.contract_address.toLowerCase(), t);
    }
    pageToken = j.next_page_token;
    if (!pageToken) break;
  }

  // Index venue.json and quotes.json
  const venueTokens = new Map<string, {
    multiplier?: string | number | null;
    pools?: { pool: string; venue: string; liquidityUsd: number; fee: number }[];
    deepest?: { pool: string; venue: string; liquidityUsd: number; fee: number } | null;
  }>();
  for (const vt of (venueData as { tokens: { stock: string; multiplier?: string | number | null; pools?: { pool: string; venue: string; liquidityUsd: number; fee: number }[]; deepest?: { pool: string; venue: string; liquidityUsd: number; fee: number } | null }[] }).tokens) {
    venueTokens.set(vt.stock.toLowerCase(), vt);
  }


  // Index Aave V4 reserves
  const aave = aaveData as unknown as {
    reserves: { reserveId: number; symbol: string; underlying: string; supplied: string; debt: string; price: string; dynamic: string }[];
    liquidations: { collateralReserveId: number; tx: string; block: number; time: string }[];
  };
  const liquidations = aave.liquidations.map((l) => {
    const at = Date.parse(l.time.slice(4).replace(" ", "T"));
    return { reserveId: l.collateralReserveId, tx: l.tx, block: l.block, at, sessionOpen: marketState(at).open };
  });
  const aaveMap = new Map<string, NonNullable<Row["aave"]>>();
  let totalCollateralUsd = 0;
  let usdcDebtUsd = 0;
  for (const r of aave.reserves) {
    const supRaw = Number(r.supplied.split(" ")[0]);
    const debtRaw = Number(r.debt.split(" ")[0]);
    const priceRaw = Number(r.price.split(" ")[0]) / 1e8;
    const dynMatch = r.dynamic.match(/\((\d+),\s*(\d+)/);
    const ltvPct = dynMatch ? Number(dynMatch[1]) / 100 : 0;
    const liqBonusPct = dynMatch ? (Number(dynMatch[2]) - 10000) / 100 : 0;
    if (r.symbol === "USDC") {
      usdcDebtUsd = (debtRaw / 1e6) * priceRaw;
    } else {
      const supUsd = (supRaw / 1e8) * priceRaw;
      totalCollateralUsd += supUsd;
      const own = liquidations.filter((l) => l.reserveId === r.reserveId);
      aaveMap.set(r.underlying.toLowerCase(), { suppliedUsd: supUsd, ltvPct, liqBonusPct, liquidations: own });
    }
  }

  const addrs = feeds.map((f) => f.contract_address);
  let pairs: Pair[] = [];
  try {
    pairs = await fetch(`https://api.dexscreener.com/tokens/v1/base/${addrs.join(",")}`, { next: { revalidate: 600 } }).then((r) => r.json());
  } catch {
    pairs = [];
  }
  const deepest = new Map<string, Pair>();
  if (Array.isArray(pairs)) {
    for (const p of pairs) {
      const t = p.baseToken.address.toLowerCase();
      if (p.quoteToken.address.toLowerCase() !== USDC || !p.liquidity?.usd) continue;
      const cur = deepest.get(t);
      if (!cur || p.liquidity.usd > (cur.liquidity?.usd ?? 0)) deepest.set(t, p);
    }
  }

  const calls: Call[] = [];
  for (const f of feeds) {
    const vt = venueTokens.get(f.contract_address.toLowerCase());
    const pool = vt?.deepest?.pool ?? deepest.get(f.contract_address.toLowerCase())?.pairAddress ?? "0x0000000000000000000000000000000000000000";
    calls.push(
      { to: f.nav_feed_address, data: "0xfeaf968c" },
      { to: f.nav_feed_address, data: "0x313ce567" },
      { to: pool, data: "0x3850c7bd" },
      { to: pool, data: "0x0dfe1681" },
      { to: f.contract_address, data: "0x1b3ed722" }, // multiplier()
    );
  }
  const [{ results }, actions] = await Promise.all([ethCalls(calls), readCorporateActions()]);


  const history = (discount as unknown as { tokens: Record<string, { silences?: Silence[] }> }).tokens;
  const fillsByToken = (fillsRecomputed as { by_token_at_2pct: Record<string, { silences: number; fills_1k: number; fills_10k: number; total_sell_usd_at_or_below_2pct: number }> }).by_token_at_2pct;

  const rows: Row[] = [];
  feeds.forEach((f, i) => {
    const addrL = f.contract_address.toLowerCase();
    const m = meta.get(addrL);
    const vt = venueTokens.get(addrL);
    const [round, dec, slot0, token0, multiplierWad] = results.slice(i * 5, i * 5 + 5);
    if (!m || !round || !dec) return;
    const frozen = Number(signed(word(round, 1))) / 10 ** Number(BigInt("0x" + word(dec, 0)));
    const frozenAt = Number(BigInt("0x" + word(round, 3)));
    const multNum = multiplierWad ? Number(BigInt(multiplierWad)) / 1e18 : Number(m.multiplier ?? vt?.multiplier ?? 1) || 1;
    const shareNav = frozen / multNum;
    const pair = deepest.get(addrL);
    const vDeepest = vt?.deepest;
    let pool: Row["pool"] = null;
    const poolAddr = vDeepest?.pool ?? pair?.pairAddress;
    if (poolAddr) {
      const base = {
        address: poolAddr,
        dex: vDeepest?.venue ?? pair?.dexId ?? "aero",
        liquidityUsd: vDeepest?.liquidityUsd ?? pair?.liquidity?.usd ?? 0,
        feeBps: vDeepest ? vDeepest.fee / 100 : undefined,
      };
      if (slot0 && token0) {
        const usdcIsToken0 = "0x" + word(token0, 0).slice(24).toLowerCase() === USDC;
        const price = poolPrice(BigInt("0x" + word(slot0, 0)), usdcIsToken0, m.decimals);
        pool = { ...base, price, source: "slot0", usdcIsToken0 };
      } else if (pair?.priceUsd) {
        pool = { ...base, price: Number(pair.priceUsd), source: "dexscreener", usdcIsToken0: true };
      }
    }
    const rf = fillsByToken[m.symbol];
    rows.push({
      symbol: m.symbol,
      decimals: m.decimals,
      pools: (vt?.pools ?? []).map((p) => ({ address: p.pool, venue: p.venue, liquidityUsd: p.liquidityUsd, feeBps: p.fee / 100 })),
      actions: actions
        .filter((a) => a.contract_address.toLowerCase() === addrL)
        .map((a) => ({ description: a.description, applied: a.status === "CORPORATE_ACTION_STATUS_APPLIED", at: a.applied_at ?? a.announced_at })),
      token: f.contract_address,
      feed: f.nav_feed_address,
      frozen,
      shareNav,
      multiplier: multNum,
      frozenAt,
      poolCount: vt?.pools?.length ?? (pool ? 1 : 0),
      pool,
      discountPct: pool ? basisPct(pool.price, frozen) : null,
      quotes: { usdc1k: null, usdc10k: null, usdc100k: null }, // filled by readLive below
      aave: aaveMap.get(addrL) ?? null,
      realFills2Pct: rf ? { silences: rf.silences, fills1k: rf.fills_1k, fills10k: rf.fills_10k, sellUsd: rf.total_sell_usd_at_or_below_2pct } : null,
      history: history[m.symbol]?.silences ?? [],
    });
  });
  rows.sort((a, b) => (b.pool?.liquidityUsd ?? 0) - (a.pool?.liquidityUsd ?? 0));

  const market = marketState(Date.now());
  if (market.open && market.closesAt) market.reopenAt = marketState(market.closesAt + 60_000).reopenAt;

  const r2 = (fillsRecomputed as { by_level: Record<string, { candle_fills: number; candle_fill_rate: number; real_volume_by_order_size: Record<string, { silences: number; fills: number; fill_rate: number }> }> }).by_level["0.02"];
  const venueInfo = (venueData as { venue: { metaquoter: string; metarouter: string } }).venue;

  // Widest $10K executable basis across the markets, measured by spikes/venue/venue.py at one pinned block.
  const tenK = (snapshot as { rows: { symbol: string; usdcIn?: number; pctAboveFeed?: number }[] }).rows
    .filter((q) => q.usdcIn === 10_000 && typeof q.pctAboveFeed === "number")
    .map((q) => ({ symbol: q.symbol, pct: q.pctAboveFeed as number }))
    .sort((a, b) => a.pct - b.pct);

  // prices and executable depth, re-read together at one block
  const live = await readLive(rows);

  return {
    basisSnapshot: { block: (snapshot as { block: number }).block, time: (snapshot as { block_time: string }).block_time, low: tenK[0], high: tenK[tenK.length - 1] },
    rows: live.rows,
    block: live.block,
    readAt: Date.now(),
    market,
    backtest: backtest as unknown as Record<string, BacktestRow>,
    historyReadAt: (discount as { read_at: string }).read_at,
    venueBlock: (venueData as { block: number }).block,
    aaveSummary: {
      spoke: (aaveData as { spoke: string }).spoke,
      block: (aaveData as { read_at_block: number }).read_at_block,
      users: (aaveData as { distinct_users: number }).distinct_users,
      borrowers: (aaveData as { distinct_borrowers: number }).distinct_borrowers,
      liquidations: (aaveData as { events: { LiquidationCall: number } }).events.LiquidationCall,
      weekdayLiquidations: liquidations.filter((l) => ![0, 6].includes(new Date(l.at).getUTCDay())).length,
      sessionLiquidations: liquidations.filter((l) => l.sessionOpen).length,
      totalCollateralUsd,
      usdcDebtUsd,
    },
    fillsSummary: {
      totalSilences: r2.real_volume_by_order_size["1000"].silences,
      candleFills2Pct: r2.candle_fills,
      candleFillRate2Pct: r2.candle_fill_rate,
      real1kFills2Pct: r2.real_volume_by_order_size["1000"].fills,
      real1kFillRate2Pct: r2.real_volume_by_order_size["1000"].fill_rate,
      real10kFills2Pct: r2.real_volume_by_order_size["10000"].fills,
      real10kFillRate2Pct: r2.real_volume_by_order_size["10000"].fill_rate,
    },
    metaquoterAddress: venueInfo.metaquoter,
    metarouterAddress: venueInfo.metarouter,
  };
}
