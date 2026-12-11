# Category brief: ShareRoute app screens

1. Reference family: Hyperliquid (chrome, density, ticket), Uniswap (market table, detail page), CoW Swap (limit orders). Measurements in REFS.md.
2. Not like siblings: dark ink terminal with amber and ice. No paper, no green theme, no editorial serif inside the app.
3. Tokens: ground #0a0c11, panel #10131a, raised #171b24, line #232938, text #ece9e1, muted #99a1b3, faint #7b849a, amber #f0b04a (actions, active state, basis), ice #a9c6ea (Chainlink NAV), up #52c08f (fillable, confirmed), down #f2766b (errors, reverts). Fonts: Schibsted Grotesk for UI, JetBrains Mono for numbers, Gloock for the landing headline only. Sizes 12, 13, 14, 16, 20, 28, 40. Radius 6px panels, 4px controls. Tabular numbers everywhere.
4. Chrome: 52px top bar with wordmark and mark, Trade, Markets, Orders, Developers, network chip with live block, Connect wallet. At 390 the four items form a second 40px row.
5. Routes:
   - /trade/[symbol]: instrument strip (symbol switcher, pool price, NAV, basis bps, multiplier, session), left basis chart and depth ladder, right 360px ticket (Instant swap | Standing order) with live quote and conversion lines.
   - /markets: summary strip (pool depth, Aave collateral, borrowers), search, sortable table (ticker, NAV, pool, basis, $10K quote, depth, multiplier, Aave collateral), rows link to detail.
   - /markets/[symbol]: breadcrumb, instrument strip, basis history, pools, multiplier and corporate actions, Aave V4 collateral and liquidation timing, fill audit, Trade button.
   - /orders: my orders with cancel, my swap receipts, public open book with fillable flag and Fill.
   - /developers: address and ABI, TypeScript helper, Solidity interface and caller, keeper command.
6. Mobile: single column, ticket first on /trade, tables become two line rows, no horizontal scroll.
7. Keep: every contract read and write, ERC-8021 suffix, wallet picker, geofence, env names, tests.
8. Done: tests green, build clean, shots of every route at 1440 and 390 opened and fixed.
