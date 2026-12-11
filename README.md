# ShareRoute: buy exact stock shares on Base at a price you cap against Chainlink NAV

**Live app:** https://shareroute.darkbook.io

**Contact:** hello@darkbook.io

Coinbase tokenized stocks (B20) trade around the clock on Base. A token is not always one share: each carries a live corporate-action multiplier (SNDKc is 8.0, NVDAc 1.000538), and its liquidity is spread over several Aerodrome Slipstream pools. ShareRoute turns "spend this much USDC on this stock, never above this distance from Chainlink NAV" into one transaction, and reports what you received in underlying shares.

Eligible non-US users only. The app blocks United States visitors at the edge.

## What one swap enforces onchain

1. **Price ceiling before the swap.** `maxBasisBps` (-1000 to +500) against the Chainlink total-return NAV becomes the pool's `sqrtPriceLimitX96`.
2. **Price ceiling after the swap.** The realized USDC per token, fees included, is checked against the same limit.
3. **Share floor.** `minSharesOutWad` is measured in shares, using the multiplier read from the B20 token in the same transaction, so a split or dividend applies the moment it takes effect.
4. **Nothing left behind.** Unspent USDC returns to the buyer and stock goes straight from the pool to the buyer.

Standing orders apply the same ceiling to resting USDC: anyone can fill an order once a pool reaches the owner's basis, earning a tip capped at 50 bps.

## Proven against Base mainnet state

`contracts/test/ForkShareRoute.t.sol` runs the real deploy script on a Base mainnet fork with real B20 tokens, Chainlink feeds, Aerodrome pools and USDC:

- buys $5 of NVDAc and $5 of AAPLc and checks the delivered value against NAV within 1%
- buys $5 of every one of the 13 registered markets
- a ceiling of -10% against NAV refuses the swap and no USDC moves

`web/test/execute.fork.test.mjs` drives the TypeScript helper through approve and swap on the same fork and checks the ERC-8021 suffix on the mined transaction.

Market snapshot at block 68716518 (`spikes/venue/`): 13 stocks with deep USDC pools, 33 Aerodrome CL pools, $13.66M of pool liquidity. A $1,000 buy quotes between -0.41% and +0.30% of Chainlink NAV across all 13.

## Use it from your app

`web/src/lib/execute.ts` and `abi.ts` are framework free (viem and ox):

```ts
import { swapUsdcForShares } from "./execute.ts";

const { hash, sharesOutWad } = await swapUsdcForShares({
  publicClient, walletClient,
  router: SHAREROUTE_ADDRESS,
  stock: "0xb20000000000000000000078ee7ce2fE4908108C", // NVDAc
  usdcIn: 5_000000n,
  maxBasisBps: 50,
  builderCode: "bc_fvuxs5r7",
});
```

It approves the exact amount, simulates, sets the share floor, adds the gas headroom Aerodrome's fee hook needs, and returns the amounts from the `SwapExecuted` event.

## Run it

Contracts need Foundry 1.9.0 or later, which runs Base's B20 precompiles.

```bash
cd contracts && forge test                 # unit, fuzz, invariant and mainnet fork tests
cd web && npm install && npm run build     # production app
npm test                                   # add FORK_RPC_URL=<anvil> for the end to end buy
```

Deploy and point the app at it:

```bash
cd contracts
forge script script/Deploy.s.sol --rpc-url https://mainnet.base.org --private-key $DEPLOYER_PRIVATE_KEY --broadcast
# web/.env.local
NEXT_PUBLIC_SHAREROUTE_ADDRESS=0x...
NEXT_PUBLIC_BUILDER_CODE=bc_fvuxs5r7
```

## Layout

- `contracts/src/ShareRoute.sol`: share-exact swap and standing NAV-basis orders, EIP-1153 transient callback guard
- `contracts/script/Deploy.s.sol`: deploys and registers every market in `spikes/venue/markets.json`
- `web/`: Next.js 16 terminal with live Chainlink rounds, pool prices, Metaquoter depth and Aave V4 collateral per stock
- `spikes/`: reproducible reads behind every market figure (`venue/venue.py`, `core/aave_v4.py`, `gap/recompute_fills.py`)
