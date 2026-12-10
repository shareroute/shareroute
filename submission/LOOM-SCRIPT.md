# Loom script, 90 seconds, one real mainnet transaction

Setup: app open on APP with a Base wallet holding 10 USDC and a little ETH, Basescan tab ready. Record from a non-US connection.

| Time | Screen | Say |
|------|--------|-----|
| 0:00 | Headline and NVDAc stage | "Stocks trade all night on Base. The question is what you are really paying, and how many shares you get." |
| 0:12 | Click SNDKc, point at 8.00x | "This token is eight shares, not one. ShareRoute reads that multiplier from the token itself, so you always trade in shares." |
| 0:25 | Back to NVDAc, USDC mode, type 5, +0.5% cap | "Five dollars of NVIDIA. My cap: no more than half a percent above Chainlink NAV." |
| 0:40 | Click Approve, confirm | "Exact approval, five dollars." |
| 0:48 | Click Swap, confirm, wait for confirmed | "One transaction. The pool gets a price limit, then the contract checks what I actually paid, fees included." |
| 1:03 | Basescan: SwapExecuted log and input data ending in 8021 | "Here it is on mainnet: USDC spent, shares received, the NAV used, and the builder code." |
| 1:17 | Standing Basis Order tab, -1% | "Or rest the order one percent under NAV and let anyone fill it when a pool gets there." |
| 1:26 | Headline | "ShareRoute. Exact shares, capped against NAV, on Base." |
