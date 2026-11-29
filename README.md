# ShareRoute: 24/7 B20 Share-Exact Execution and NAV Basis Desk on Base

ShareRoute is an onchain execution and standing basis-order protocol for Coinbase B20 tokenized stocks on Base (`chainId 8453`). It converts between raw B20 token balances and corporate-action-adjusted underlying shares, quotes executable depth across Aerodrome Slipstream concentrated-liquidity pools via Aero Metaquoter, enforces signed Chainlink NAV basis guards on every swap and standing order 24/7, and appends ERC-8021 Builder Code attribution on every write transaction.

## Architecture

```
+-----------------------------------------------------------------------------------+
|                        ShareRoute Terminal (Next.js 16 + Wagmi)                   |
|  - Live JSON-RPC batch reads across 14 Chainlink V3 feeds & 29 Aero CL pools      |
|  - Share-Exact Ticket: input underlying shares or USDC, preview NAV & Metaquoter  |
|  - Aave V4 Equities Spoke collateral & CF monitor (0x17905db0...e7b8d)            |
|  - ERC-8021 Builder Code calldata suffix (ox/erc8021 Attribution.toDataSuffix)    |
+-----------------------------------------+-----------------------------------------+
                                          |
                                          v
+-----------------------------------------------------------------------------------+
|                        ShareRoute.sol (Solidity 0.8.26, Base)                     |
|  - swapUsdcForShares(stock, usdcIn, maxBasisBps, minSharesOutWad)                 |
|  - createOrder(stock, usdcAmount, maxBasisBps, tipBps, expiry, minSilence)        |
|  - fillOrder(id, usdcIn) / cancelOrder(id) / expireOrder(id)                      |
|  - EIP-1153 transient storage (tstore/tload) callback guard on uniswapV3Swap      |
|  - Dual price enforcement: marginal sqrtPriceLimitX96 + post-swap realized basis  |
+--------------------+-----------------------------------------+--------------------+
                     |                                         |
                     v                                         v
+----------------------------------------+   +--------------------------------------+
|  Chainlink Total-Return V3 NAV Feeds   |   |  Aerodrome Slipstream CL Pools       |
|  - 14 B20 stock feeds (8 decimals)     |   |  - Factory 0x9CB22058...2aD07a76     |
|  - Multiplier-aware per-share pricing  |   |  - Metaquoter 0x1dDfeC50...d0d8227868|
|    (e.g. SNDKc 8.0x, NVDAc 1.0005x)    |   |  - Direct pool.swap() execution      |
+----------------------------------------+   +--------------------------------------+
```

## Onchain Evidence (Base Mainnet, Block 63,743,848)

Every figure in the repository and web application is produced by reproducible scripts in `spikes/` against Base mainnet RPCs:

1. **Multi-Pool Aerodrome CL Depth and Corporate-Action Multipliers (`spikes/venue/venue.py`, block `63743848`):**
   - `14` active Chainlink B20 NAV feeds, `13` deep USDC markets (`>= $100,000` pool liquidity, `$12.13M` combined depth across `29` pools on `4` Aerodrome CL factories).
   - Non-unit corporate-action multipliers read directly from Coinbase B20 metadata: `SNDKc` (`8.00x` shares per token, token NAV `$680.40`, underlying share NAV `$85.05`), `NVDAc` (`1.000538x`, `$149.61`), `AAPLc` (`1.000500x`, `$358.33`), `GOOGLc` (`1.000377x`, `$276.03`), `METAc` (`1.000314x`, `$628.82`).
   - Executable basis vs Chainlink NAV quoted via Aero Metaquoter (`0x1dDfeC5058180C207F55BB77D95AcDd0d8227868`) at `$1,000`, `$10,000`, and `$100,000` order sizes: ranges from `-1.26%` (`MSTRc`) and `-0.31%` (`METAc`) to `+0.20%` (`NVDAc`), `+0.24%` (`GOOGLc`), and `+1.89%` (`SNDKc`) at `$10,000`.
2. **Aave V4 Equities Spoke Collateral and Liquidation Timing (`spikes/core/aave_v4.py`, block `63320176`):**
   - Spoke `0x17905db0e4a3514467539956c084180616ae7b8d` holds `$19.13M` in B20 stock collateral and `$8.42M` in USDC debt across `1,463` distinct users and `610` borrowers (`7,975` `Supply`, `4,124` `Borrow`, `49` `LiquidationCall` events from deploy block `51,478,830`).
   - `48` of `49` liquidations executed during live weekday sessions; only `1` occurred on a Monday reopen print (`2026-10-26 00:00Z`), confirming that execution and collateral management must operate 24/7 rather than only during weekend oracle silences.
3. **Swap-Level Replay vs Hourly Candles (`spikes/gap/recompute_fills.py` and `spikes/gap/out/fills.json`):**
   - Replaying every `Swap` event across `47` off-hours feed silences on `7` tokens shows that a `-2%` weekend-only bid filled in `6 of 47` silences (`12.8%`) at a `$1,000` order size and `5 of 47` (`10.6%`) at `$10,000`, compared to `20 of 47` (`42.6%`) when estimated from 1-hour candle lows. ShareRoute removes the weekend-only lockout (`minSilence = 0` supported) and adds instant 24/7 NAV-guarded share swaps (`swapUsdcForShares`).

## Repository Layout

- `contracts/src/ShareRoute.sol`: 24/7 share-exact swap and standing NAV-basis order contract with EIP-1153 transient callback verification, marginal `sqrtPriceLimitX96` calculation, post-swap realized basis check, and corporate-action share conversion.
- `contracts/src/WeekendBid.sol`: Specialized off-hours discount order contract.
- `contracts/test/ShareRoute.t.sol` and `contracts/test/WeekendBid.t.sol`: 35 Foundry unit, fuzz, and stateful invariant tests (`4,096` calls per invariant run).
- `web/`: Next.js 16 + Wagmi v3 + Viem + ERC-8021 terminal reading live Base Chainlink rounds, Aerodrome CL `slot0` prices, Metaquoter depth, and Aave V4 Equities Spoke collateral.
- `spikes/`: Reproducible Python verification scripts (`venue/venue.py`, `core/aave_v4.py`, `core/markets.py`, `gap/base_gaps.py`, `gap/bid_backtest.py`, `gap/fills.py`, `gap/recompute_fills.py`).
- `research/DECISION.md`: Multi-engine `rs` research synthesis and candidate evaluation record.

## Verification

```bash
# 1. Smart contracts (35 unit, fuzz, and invariant tests)
cd contracts && forge test

# 2. Onchain venue and swap-level fill verification
/opt/homebrew/bin/python3.12 -I spikes/venue/venue.py
python3 -I spikes/gap/recompute_fills.py

# 3. Web application tests and production build
cd web && npm test && npm run build
```
