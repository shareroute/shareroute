import { marketState } from "./market.ts";
import type { BacktestRow, Desk, Row, Silence } from "./types.ts";
import backtest from "../../data/bid_backtest.json" with { type: "json" };
import discount from "../../data/discount.json" with { type: "json" };
import fillsRecomputed from "../../data/fills_recomputed.json" with { type: "json" };
import venueData from "../../data/venue.json" with { type: "json" };
import quotesData from "../../data/quotes.json" with { type: "json" };
import aaveData from "../../data/aave_v4.json" with { type: "json" };

const RPCS = [
  ...(process.env.NEXT_PUBLIC_RPC_URL ? [process.env.NEXT_PUBLIC_RPC_URL] : []),
  "https://base-rpc.publicnode.com",
  "https://base.drpc.org",
  "https://1rpc.io/base",
  "https://mainnet.base.org",
];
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
        body: JSON.stringify(body), cache: "no-store", signal: AbortSignal.timeout(9000),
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

export async function getDesk(): Promise<Desk> {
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

  const quoteMap = new Map<string, { usdc1k: number | null; usdc10k: number | null; usdc100k: number | null }>();
  for (const q of (quotesData as { rows: { symbol: string; usdcIn?: number; pctAboveFeed?: number }[] }).rows) {
    const cur = quoteMap.get(q.symbol) ?? { usdc1k: null, usdc10k: null, usdc100k: null };
    if (q.usdcIn === 1000 && typeof q.pctAboveFeed === "number") cur.usdc1k = q.pctAboveFeed;
    if (q.usdcIn === 10000 && typeof q.pctAboveFeed === "number") cur.usdc10k = q.pctAboveFeed;
    if (q.usdcIn === 100000 && typeof q.pctAboveFeed === "number") cur.usdc100k = q.pctAboveFeed;
    quoteMap.set(q.symbol, cur);
  }

  // Index Aave V4 reserves
  const aaveMap = new Map<string, { suppliedUsd: number; ltvPct: number; liqBonusPct: number }>();
  let totalCollateralUsd = 0;
  let usdcDebtUsd = 0;
  for (const r of (aaveData as { reserves: { symbol: string; underlying: string; supplied: string; debt: string; price: string; dynamic: string }[] }).reserves) {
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
      aaveMap.set(r.underlying.toLowerCase(), { suppliedUsd: supUsd, ltvPct, liqBonusPct });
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
    );
  }
  const { results, block } = await ethCalls(calls);

  const history = (discount as unknown as { tokens: Record<string, { silences?: Silence[] }> }).tokens;
  const fillsByToken = (fillsRecomputed as { by_token_at_2pct: Record<string, { silences: number; fills_1k: number; fills_10k: number; total_sell_usd_at_or_below_2pct: number }> }).by_token_at_2pct;

  const rows: Row[] = [];
  feeds.forEach((f, i) => {
    const addrL = f.contract_address.toLowerCase();
    const m = meta.get(addrL);
    const vt = venueTokens.get(addrL);
    const [round, dec, slot0, token0] = results.slice(i * 4, i * 4 + 4);
    if (!m || !round || !dec) return;
    const frozen = Number(signed(word(round, 1))) / 10 ** Number(BigInt("0x" + word(dec, 0)));
    const frozenAt = Number(BigInt("0x" + word(round, 3)));
    const multNum = Number(m.multiplier ?? vt?.multiplier ?? 1) || 1;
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
        const sqrt = Number(BigInt("0x" + word(slot0, 0))) / 2 ** 96;
        const raw = sqrt * sqrt;
        const usdcIsToken0 = "0x" + word(token0, 0).slice(24).toLowerCase() === USDC;
        const price = usdcIsToken0 ? 10 ** (m.decimals - 6) / raw : raw * 10 ** (m.decimals - 6);
        pool = { ...base, price, source: "slot0" };
      } else if (pair?.priceUsd) {
        pool = { ...base, price: Number(pair.priceUsd), source: "dexscreener" };
      }
    }
    const rf = fillsByToken[m.symbol];
    rows.push({
      symbol: m.symbol,
      token: f.contract_address,
      feed: f.nav_feed_address,
      frozen,
      shareNav,
      multiplier: multNum,
      frozenAt,
      poolCount: vt?.pools?.length ?? (pool ? 1 : 0),
      pool,
      discountPct: pool ? (pool.price / frozen - 1) * 100 : null,
      quotes: quoteMap.get(m.symbol) ?? { usdc1k: null, usdc10k: null, usdc100k: null },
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

  return {
    rows,
    block,
    readAt: Date.now(),
    market,
    backtest: backtest as unknown as Record<string, BacktestRow>,
    historyReadAt: (discount as { read_at: string }).read_at,
    aaveSummary: {
      spoke: (aaveData as { spoke: string }).spoke,
      block: (aaveData as { read_at_block: number }).read_at_block,
      users: (aaveData as { distinct_users: number }).distinct_users,
      borrowers: (aaveData as { distinct_borrowers: number }).distinct_borrowers,
      liquidations: (aaveData as { events: { LiquidationCall: number } }).events.LiquidationCall,
      weekdayLiquidations: 48,
      reopenLiquidations: 1,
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
