export type Silence = {
  close: string; open: string; hours: number; weekend: boolean;
  feed_close: number; feed_open: number; reopen_move_pct: number;
  dex_low_pct: number; dex_high_pct: number; dex_volume_usd: number;
};

export type Row = {
  symbol: string;
  token: string;
  feed: string;
  frozen: number;          // Chainlink total-return token NAV (USD per B20 token)
  shareNav: number;        // Underlying per-share NAV = frozen / multiplier
  multiplier: number;      // B20 corporate-action multiplier (e.g. SNDKc = 8, NVDAc = 1.000538)
  frozenAt: number;        // unix seconds of the last Chainlink round
  poolCount: number;       // number of discovered Aerodrome CL pools across Base factories
  pool: { address: string; dex: string; price: number; source: "slot0" | "dexscreener"; usdcIsToken0: boolean; liquidityUsd: number; feeBps?: number } | null;
  decimals: number;
  pools: { address: string; venue: string; liquidityUsd: number; feeBps: number }[];
  actions: { description: string; applied: boolean; at: string }[]; // Coinbase corporate-actions API
  discountPct: number | null; // DEX vs Chainlink NAV, negative means pool trades below NAV
  quotes: { usdc1k: number | null; usdc10k: number | null; usdc100k: number | null }; // Metaquoter % vs NAV
  aave: {
    suppliedUsd: number; ltvPct: number; liqBonusPct: number;
    liquidations: { tx: string; block: number; at: number; sessionOpen: boolean }[];
  } | null;
  realFills2Pct: { silences: number; fills1k: number; fills10k: number; sellUsd: number } | null;
  history: Silence[];
};

export type BacktestRow = {
  silences: number; fills: number; fill_rate: number; mean_saving_pct_per_fill: number;
  worst_fill_pct: number; expected_saving_pct_per_silence: number;
};

export type AaveSummary = {
  spoke: string;
  block: number;
  users: number;
  borrowers: number;
  liquidations: number;
  weekdayLiquidations: number;
  sessionLiquidations: number;
  totalCollateralUsd: number;
  usdcDebtUsd: number;
};

export type FillsSummary = {
  totalSilences: number;
  candleFills2Pct: number;
  candleFillRate2Pct: number;
  real1kFills2Pct: number;
  real1kFillRate2Pct: number;
  real10kFills2Pct: number;
  real10kFillRate2Pct: number;
};

export type Desk = {
  rows: Row[];
  block: number;
  readAt: number;
  market: { open: boolean; reopenAt: number | null; closesAt: number | null; reason: string };
  backtest: Record<string, BacktestRow>;
  historyReadAt: string;
  venueBlock: number;
  basisSnapshot: { block: number; time: string; low: { symbol: string; pct: number }; high: { symbol: string; pct: number } };
  aaveSummary: AaveSummary;
  fillsSummary: FillsSummary;
  metaquoterAddress: string;
  metarouterAddress: string;
};
