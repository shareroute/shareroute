# Launch film sources

Every figure on screen, with the call that produced it. Live app figures read from https://shareroute-eight.vercel.app by a signed-out browser capture on 2026-12-12 (UTC). Base Sepolia receipts read from the Blockscout Base Sepolia explorer and `.progress/SEPOLIA.md`.

| On screen | Value | Source |
|---|---|---|
| SNDKc multiplier | 8.00x | /markets row SNDKc, "Multiplier" column, every figure at Base block 69,594,339 (capture markets-mult) |
| "6 of 13 markets are not one share per token" | 6 of 13 | /markets header tile "Multiplier other than 1: 6 of 13"; sorted by Multiplier the top six rows are SNDKc, MSFTc, NVDAc, AAPLc, GOOGLc, METAc |
| Chainlink NAV per token / per share | $689.84 per token, $86.23 per share | /trade/SNDKc header, Aerodrome Metaquoter quote at Base block 69,594,200 |
| 10 SNDK shares = 1.250000 SNDKc | 10 shares, 1.250000 tokens, you pay $863.86 | /trade/SNDKc?unit=shares&amount=10 ticket, Metaquoter at Base block 69,594,200 |
| Ceiling at -100 bps | $682.94 per token, pool +0.18% from NAV | /trade/SNDKc ticket after selecting "-100 bps", capture trade-ceiling |
| Standing order terms | 10 shares, limit -50 bps = $686.39 per token, escrow $858.85, filler tip 10 bps | /trade/SNDKc ticket, "Standing order" tab, capture trade-order |
| Share-exact swap on Base Sepolia | 1,000 tUSD for 1.46624761 tSNDK (8 shares per token) | tx `0x30b243dc2e75cc6f625c0d3bea2e87b47adee24492fcda069ef8bd72436c1e4b`, block 70905929, swapUsdcForShares; https://base-sepolia.blockscout.com/tx/0x30b243dc2e75cc6f625c0d3bea2e87b47adee24492fcda069ef8bd72436c1e4b |
| Keeper fill on Base Sepolia | fillOrder, 0.73129556 tSNDK to the owner, 498.753117 tUSD spent, 1.246882 tUSD tip (25 bps) | tx `0xec72bd1b1b09d0b6567f6bc1dddacdfadcd7590ce26198ca7fc5db855809a1be`, block 70906014; https://base-sepolia.blockscout.com/tx/0xec72bd1b1b09d0b6567f6bc1dddacdfadcd7590ce26198ca7fc5db855809a1be |
| /developers call | swapUsdcForShares, createOrder, fillOrder | /developers "Interface and call" block |

Blind spots: the Sepolia contracts run against labelled test tokens (tUSD, tSNDK) with deployer-set prices, so the transactions prove the contract behaviour, not market depth. Mainnet figures are quotes read from Base, not executed trades. The explorer shown is Blockscout because Basescan answers automated browsers with a security challenge.
