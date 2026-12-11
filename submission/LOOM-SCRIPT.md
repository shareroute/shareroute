# Loom script, 90 seconds, one real mainnet transaction

Setup: ShareRoute deployed with ./scripts/mainnet-deploy.sh. Base wallet holding 10 USDC and a little ETH, connected on a non-US connection. Basescan tab ready.

| Time | Screen | Say |
|------|--------|-----|
| 0:00 | `/` hero, point at "10 SNDKc is 80 shares" | "A stock token on Base is not always one share. Ten SNDK tokens are eighty shares." |
| 0:10 | Hero instrument, type 10 shares of SNDKc | "Ask for ten shares and it buys one and a quarter tokens. The quote is the live pool, against Chainlink NAV." |
| 0:20 | `/markets`, sort by basis | "Thirteen stocks, every figure from the same block: NAV, pool price, basis, depth." |
| 0:30 | `/trade/NVDAc`, USDC 5, +50 bps | "Five dollars of NVIDIA. My ceiling: half a percent over NAV." |
| 0:40 | Approve, Buy, wait for "Received" | "One transaction. The pool gets a price limit, then the contract checks what I actually paid." |
| 0:55 | Basescan: SwapExecuted log and input data ending in 8021 | "On mainnet: USDC spent, shares received, the NAV used, and the builder code." |
| 1:05 | Standing order tab, -100 bps, Place standing order | "Or bid one percent under NAV and walk away." |
| 1:13 | `/orders`: fill line table, open book | "The keeper fills it the moment the pool gets there, day or night, and earns the tip." |
| 1:22 | `/developers`, Solidity interface | "Any app on Base can call it. Buy shares, not tokens." |
