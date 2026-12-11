# Parity with direct competitors

| Element | Hyperliquid | CoW Swap | Uniswap | Aerodrome | ShareRoute |
|---|---|---|---|---|---|
| Instrument header (price, reference, change) | yes | no | yes | no | build: price, NAV, basis, multiplier, session, feed age |
| Price chart | candles | no | line | no | build: past off-hours basis ranges against NAV |
| Order ticket with market and limit tabs | yes | yes | yes | no | build: Instant swap and Standing order |
| Wallet balance and Max chip | yes | yes | yes | yes | build: USDC balance with 25, 50, Max |
| Quote with price impact before signing | yes | yes | yes | yes | build: live Metaquoter quote and conversion breakdown |
| Depth or order book | order book | no | no | no | build: executable depth at $1K, $10K, $100K |
| Sortable market table with search | yes | no | yes | pools | build |
| My open orders with cancel | yes | yes | yes | no | build |
| Public order book with fill status | yes | explorer | no | no | build: fillable now flag and Fill action |
| Receipts or trade history | yes | yes | yes | no | build: from contract events |
| Asset logos | yes | yes | yes | yes | skip: Coinbase publishes no logo set for B20 tokens; a monogram tile identifies each ticker |
| Network chip and connect | yes | yes | yes | yes | build |
| Developer integration page | docs site | docs site | docs site | docs site | build: /developers |
