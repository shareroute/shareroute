# shareroute: why we are building it, and why a user picks it

## The one sentence
ShareRoute executes 24/7 share-exact swaps and standing NAV-basis orders for Coinbase B20 stock tokens on Base Aerodrome Slipstream with onchain corporate-action multiplier accounting and Chainlink NAV basis guards.

## Who it is for
Non-US traders and Aave V4 borrowers on Base moving USDC into and out of Coinbase B20 stock tokens (`NVDAc`, `GOOGLc`, `SNDKc`, `METAc`, `AMZNc`, `AAPLc`, `TSLAc`, `MSFTc`, `SPCXc`, `MSTRc`).

## What they do today, and what breaks
Today traders swap raw B20 token units on Aerodrome or place weekend-only bids. Three things break: (1) B20 corporate-action multipliers (`8.0x` on `SNDKc`, `1.000538x` on `NVDAc`) mean `1 token != 1 share`; (2) liquidity is split across 29 Aerodrome CL pools on 4 factories with `$10K` basis ranging from `-1.26%` to `+1.89%` vs NAV; (3) swap-level replay (`spikes/gap/out/fills_recomputed.json`) proves weekend-only `-2%` bids filled in only `6 of 47` silences (`12.8%`) at `$1K` while reverting all week with `FeedTooFresh()`.

## Why shareroute and not the others
ShareRoute operates 24/7 (`minSilence = 0` supported alongside off-hours thresholds), prices orders in exact underlying shares via `multiplierWad`, checks both marginal `sqrtPriceLimitX96` and post-swap realized basis against Chainlink total-return NAV, and quotes all 13 deep markets via Aero Metaquoter (`0x1dDfeC5058180C207F55BB77D95AcDd0d8227868`).

## What makes it ours
Direct EIP-1153 transient-storage (`tstore`/`tload`) callback verification on Aerodrome Slipstream pools, full swap-level replay verification across 47 silences, and live Aave V4 Equities Spoke (`0x17905db0e4a3514467539956c084180616ae7b8d`) integration.

## The bar for "it works"
42 passing Foundry tests (unit, fuzz, stateful invariants and Base mainnet fork), 23 web tests including the keeper and swap helper on a Base fork, a verified must-fail mutation on `PriceAboveLimit`, and live Base reads pinned to one block per page.
