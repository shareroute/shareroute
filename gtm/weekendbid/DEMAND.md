# weekendbid: what users said they want

One block per piece of evidence. The quote is verbatim from the URL; `gtm verify` fetches it.
Minimums: 3 X authors, 2 Reddit/HN/forum threads, 2 blogs or newsletters, 1 paper.

### Holders want a real price while the oracle is frozen: Robinhood volume is mostly off-hours
https://x.com/JohannKerbrat/status/2098532668669628663
> More than 72% of Robinhood Stock Token volume is happening after hours
who: @JohannKerbrat
date: 2026-09-11
means: the buyers are already there at night and on weekends; a bid armed for those hours meets existing flow.

### Weekend liquidity is thin because minting stops
https://x.com/gate_ventures/status/2097559674682011916
> APs cannot mint continuously, so it creates a clear weekend liquidity gap.
who: @gate_ventures
date: 2026-09-09
means: weekend sellers into a thin book are the counterparty of the bid; the gap is structural, not a one-off.

### Weekend price of the token is a question mark to a buyer
https://x.com/tomdrawneth/status/2126241251934851480
> what happens to the token's price on a weekend, when the stock market is shut and the chain is not?
who: @tomdrawneth
date: 2026-11-27
means: a buyer asks this before buying; the product answers it with a price pegged to the frozen reference and a floor under what they pay.

### Redemption is closed on weekends, so only the DEX price exists
https://x.com/jussy_world/status/2115149068972499263
> Robinhood stock tokens can't be redeemed on weekends
who: @jussy_world
date: 2026-10-27
means: no arbitrageur closes a weekend dislocation by redeeming, so an overshoot below the frozen price can persist long enough for a resting bid to fill.

### The weekend move is priced only partly before the reopen
https://x.com/CredoraNetwork/status/2125658379582624035
> By the 01:00 UTC overnight reopen, the perp had priced 52% of that move and the tokens 47% to 57%.
who: @CredoraNetwork
date: 2026-11-25
means: the token price before the reopen is an incomplete estimate of the reopen print; a bid pegged to the frozen price is measured against the reopen.

### Oracle sits still, token keeps trading, Monday gap
https://www.reddit.com/r/defi/comments/1x88fif/is_price_exposure_enough_for_rwa_assets_to_work/phuzcao/
> over a weekend the oracle price sits still while the token can keep trading onchain, so a Monday gap can blow straight through liquidation levels.
who: u/Emergency_Part_3992
date: 2026-10-20
means: the frozen-oracle window is the known hazard; the product uses the same frozen price as its peg.

### Tokens deviate from the underlying outside market hours and the gap cannot be closed on demand
https://www.reddit.com/r/defi/comments/1vl1l3t/opportunities_of_stock_tokens/p330trz/
> A token can deviate from the underlying asset, particularly outside market hours.
who: u/icnews10
date: 2026-08-11
means: users already see the deviation and ask whether it can be traded; a resting bid trades it without needing mint or redeem.

### Weekend trading grew 23-fold, so weekend buyers are a growing crowd
https://cryptobriefing.com/xstocks-weekend-dex-volume-surges/
> Median weekend-day trading in tokenized stocks on Solana grew roughly 23-fold between July and September
who: Vivian Nguyen, Crypto Briefing
date: 2026-10-12
means: the weekend buyer pool is large and growing; the bid is sized for buyers who already trade when the market is shut.

### The weekend price is a weak predictor of the Monday open
https://www.chaotic.markets/blog/onchain/tokenized-stocks-weekend-price-monday-open
> A token within a quarter percent of the last close was right in 34 of 70 cases.
who: chaotic.markets
date: 2026-10-13
means: nobody can read the weekend price as a forecast, so buyers want a fixed rule (a bid pegged to the last frozen price) instead of chasing the weekend tape.

### Weekend gap arbitrage needs the weekend gap to be a trade
https://blog.everstrike.io/tokenized-stock-arbitrage-trading-the-weekend-gap-before-mondays-open/
> They keep trading through the weekend, and with no share price to anchor them, they tend to drift with whatever the people still trading are feeling.
who: Henrik, Everstrike
date: 2026-11-15
means: the missing anchor is the product: the frozen Chainlink price is the anchor the bid pegs to.

### Closed-hours liquidity shocks are the documented cost to a market buyer
https://coinmetrics.substack.com/p/stock-market-that-never-sleeps-inside
> These tokenized assets currently primarily trade during market hours and experience liquidity shocks during closed hours.
who: Coin Metrics State of the Network
date: 2026-11-03
means: a market buy during a closed-hours shock pays the shock; a resting bid is paid by it.

### The feed itself says it holds the last close and has no off-hours heartbeat
https://docs.chain.link/data-feeds/tokenized-equity-feeds/coinbase
> the feed holds the last close even though the contract remains callable via ... These feeds do not have heartbeats during off-hours.
who: Chainlink documentation
date: 2026-11-28
means: the peg is well defined (the last close, with updatedAt as proof) and the bid must expire at the reopen when the feed moves.

### Off-hours tokenized-stock marks are a research problem
https://arxiv.org/abs/2610.21491
> Tokenized equities trade while listed markets are closed
who: Cha et al.
date: 2026-10-15
means: academic framing that closed-window marks are stale-prone; supports measuring fills against the reopen print, not the weekend tape.
