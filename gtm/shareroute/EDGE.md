# shareroute: tools that put us ahead

swept: 2026-12-11

What shipped recently (SDKs, protocol features, precompiles, papers, APIs, models) that teams on the
default stack are not using. Each entry ends adopted, spiked, rejected with a reason, or candidate.

### Base Validity Transactions (Cobalt)
https://docs.base.org/specifications/build-transaction/validity-transactions
released: 2026-09-30
edge: a signed swap that the sequencer includes only when a storage predicate holds, so a bid can be "pool sqrtPriceX96 at or below the bid" with no failed-transaction gas while the price is above it. Predicates read raw storage; the NVDAc pool price sits in slot 6, low 160 bits (spikes/gap/out/validity_probe.json). The doc caps a submission's block_number bound at 60 seconds, so a keeper re-submits the signed order every minute until the reopen.
competitors: none found; rs ask -e pplx "limit order protocol Base chain 2026 new launch conditional order onchain" surfaced no stock-token product using it.
status: spike spikes/gap/validity_probe.py

### Chainlink tokenized equity feeds for Coinbase B20 stocks on Base
https://docs.chain.link/data-feeds/tokenized-equity-feeds/coinbase
released: 2026-08-24
edge: the frozen last close with updatedAt is the peg the bid reads; the same rounds give every silence and reopen print the backtest uses (116 days, 2,093 NVDAc rounds). Go-live date from Cointelegraph via TradingView News, datePublished 2026-08-24.
competitors: Aave V4 and Morpho price stock collateral from the same feeds; no bid product found.
status: adopted spikes/gap/base_gaps.py

### Base Builder Codes (ERC-8021)
https://docs.base.org/specifications/builder-codes/overview
released: 2025-12-04
edge: appending the code as a calldata suffix attributes every fill to us on the Base dashboard, which is the onchain traction the Stocks Maxxing judging counts. The doc says minting codes onchain is paused and attribution does not depend on the registry.
competitors: none found for stock-token orders; query "Base Builder Codes ERC-8021 attribution docs" returned docs and wallet guides only.
status: adopted web/keeper/fill.mjs

### B20 changelog, Cobalt and Denim hardforks
https://docs.base.org/specifications/b20/changelog
released: 2026-11-05
edge: B20 storage layout is stable per hardfork, which lets a storage predicate watch a stock token's pause bitmask (offset 11) and supply cap, so a bid can refuse to fill into a paused token. Cobalt added scheduled multiplier updates, which move the token price against the feed on a corporate action.
competitors: none found; the changelog is the only source.
status: adopted web/src/lib/readLive.ts

### Aero Slipstream V3 (dynamic fees, internal MEV capture)
https://www.aero.xyz/articles/aero-launches-today/
released: 2026-10-21
edge: the venue the bid fills against changed at launch; fill price and fee for a resting bid depend on the dynamic fee and the pool's internal MEV auction, which the backtest ignores. Candidate to measure fill fee on the deepest NVDAc pool (fee 459, tickSpacing 10).
competitors: Aerodrome pool users only; no limit-order product from Aero found (query "Aerodrome Slipstream new release 2026 limit order").
status: adopted web/src/lib/readLive.ts

### 1inch Limit Order Protocol v4.3.4 with ChainlinkCalculator
https://github.com/1inch/limit-order-protocol/releases
released: 2026-09-24
edge: ChainlinkCalculator in contracts/extensions prices a maker order off a Chainlink feed, the same peg as the bid; the maker keeps USDC in their own wallet until a taker fills.
competitors: the default stack for onchain limit orders; no stock-token weekend product on it found. Deployment on Base unconfirmed.
status: candidate

### arXiv 2608.09188, disclosure frontiers for 24/7 equity-perpetual oracles
https://arxiv.org/abs/2608.09188
released: 2026-08-10
edge: shows cross-venue agreement is not price discovery in closed windows, so the reopen print, not the weekend tape, is the right yardstick for fill quality.
competitors: none found building on it.
status: candidate

### arXiv 2610.21491, NEST stale-robust tokenized-stock measurement
https://arxiv.org/abs/2610.21491
released: 2026-10-15
edge: stale-robust marks for tokenized equities off-hours; a method for scoring fills against closed-window marks.
competitors: none found building on it.
status: rejected the measurement targets a crypto-treasury LETF stack, not Base stock-token bids

## Sweep log

- rs-pplx "Base Builder Codes ERC-8021 attribution docs" -> 11 sources, official docs and base/builder-codes
- rs-pplx "Base B20 token standard precompile changelog" -> 10 sources, Beryl, Cobalt, Denim dates
- rs-pplx "limit order protocol Base chain 2026 new launch conditional order onchain" -> 20 sources, surfaced Validity Transactions
- rs-pplx "arxiv tokenized equities weekend price discovery 24/7 trading after-hours" -> 2 arXiv papers
- github-api "1inch/limit-order-protocol releases" -> 2 releases, newest 4.3.4 on 2026-09-24
- github-api "aerodrome-finance/slipstream releases" -> 0 releases, last commit 2026-04-10
- github-api "cowprotocol/composable-cow releases" -> 0 releases
- base-rpc "base_sendRawTransactionValidity malformed params on mainnet.base.org" -> 1 reply, error -32602, method served
- rs-chatgpt "Base Stocks Maxxing B20 corporate action multiplier Aerodrome Metaquoter" -> 27 sources, surfaced 402.com.tr/stocks and dromos.kitchen
- websearch "Base tokenized stocks announcement December 2026" -> 9 sources: 27 and 50 more stock tokens made liquid late November, no new execution primitive
- websearch "Aerodrome Aero December 2026 release limit orders tokenized stocks Base" -> 9 sources, no Aero limit-order product
- base-docs llms.txt and B20 changelog, read 2026-12-11 -> Denim live on mainnet since 2026-11-05, no newer B20 entry
