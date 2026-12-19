# X series sources

Live app: https://shareroute-eight.vercel.app, captured signed out on 2026-12-19 (IST). Footage is screen capture or crops of 2x screen captures of the live pages. The end card is drawn with the product's mark and fonts.

Figures visible in footage belong to the route and capture time listed for that scene. Live quotes move between blocks, so two scenes can show different basis values for one market.

| Ep | Where | Number | Source | Read |
|---|---|---|---|---|
| 01 | screen, post | SNDKc +29 bps at $1K, +30 at $10K, +72 at $100K, spot +26 | /markets/SNDKc, Executable depth, Base block 72,323,135 | 2026-12-19 10:13 |
| 01 | screen, post | NVDAc -64 at $1K, -64 at $10K, -62 at $100K, spot -65 | /markets/NVDAc, Executable depth, Base block 72,323,315 | 2026-12-19 10:13 |
| 02 | screen, post | 7 off-hours stretches, Oct 23 to Nov 26 | web/data/discount.json, tokens.NVDAc.silences (read_at 2026-11-28T08:29Z); /markets/NVDAc Basis history | 2026-12-19 10:08 |
| 02 | screen, post | Nov 6: pool low 6.23% under held NAV, 51 hours | same file: dex_low_pct -6.231, hours 51.35, close 2026-11-06T21:39:16Z | 2026-12-19 |
| 03 | screen, post | Bid 2% under NAV: $1K filled 3 of 7, $10K 2 of 7, $830,526 sold at or below the bid | /markets/NVDAc, Fill audit | 2026-12-19 10:08 |
| 03 | screen, post | All replayed markets: $1K bid filled 6 of 47 (12.8%) | same panel, footer line | 2026-12-19 10:08 |
| 04 | screen, post | NVDAc 1.000538x, $142.02 per token, $141.94 per share, Cash Dividend announced Nov 19 and applied Oct 1 | /markets/NVDAc, Multiplier and corporate actions | 2026-12-19 09:50 |
| 04 | screen, post | SNDKc 8.00x, $736.00 per token, $92.00 per share, 8-for-1 split applied Nov 20 | /markets/SNDKc, same panel | 2026-12-19 09:50 |
| 05 | screen, post | 33 Aerodrome pools tracked, 13 markets, NVDAc 7 pools | /markets header tiles and NVDAc row, Base block 72,324,384 | 2026-12-19 10:11 |
| 05 | screen, post | Routed pool $4,090,716; 2 pools with USDC liquidity; second $239,772 | /markets/NVDAc, Aerodrome pools, venue scan block 68,716,518 | 2026-12-19 09:50 |
| 06 | screen, post | $19.53M Aave V4 stock collateral, 610 borrowers | /markets header tiles, Base block 72,324,521 | 2026-12-19 10:11 |
| 06 | screen, post | NVDAc $5,068,780 supplied, 70% collateral factor, 5.5% bonus, 21 liquidations, 9 in US session | /markets/NVDAc, Aave V4 collateral, Spoke at block 63,320,176 | 2026-12-19 09:50 |
| 07 | screen, post | swapUsdcForShares interface, Base chain id 8453 | /developers, Interface and call | 2026-12-19 10:12 |
| 07 | screen | Base Sepolia, status success, block 70905958, test tokens | eth_getTransactionReceipt on sepolia.base.org for 0xe6a9f5e1d8da559b392639ffa0b3fdb3e6a642977d1be1529982b8175eda0178 (status 0x1); .progress/SEPOLIA.md; sepolia.basescan.org capture | 2026-12-19 |
| banner | image | Market table rows | /markets, Base block 72,320,576 | 2026-12-19 |

Contract on Base mainnet: 0xD226A76D04E120FF1cd81E0cB36CF71DAC567372 (DEPLOYMENT.md).
