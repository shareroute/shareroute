# ShareRoute: buy shares, not tokens

**Live app:** https://shareroute-eight.vercel.app

Coinbase tokenized stocks (B20) on Base trade around the clock, and a token is not always one share. Every token carries a corporate-action multiplier: 10 SNDKc is 80 shares. ShareRoute turns "buy this many shares, never more than this far over Chainlink NAV" into one transaction, and keeps a standing order working when you are away.

Eligible non-US users only. Trading and order pages are closed to United States visitors at the edge.

## What only ShareRoute does

1. **Share-exact conversion.** Orders and receipts are counted in underlying shares, with the multiplier read from the B20 token in the same transaction, so a split or dividend applies the moment it takes effect.
2. **Standing NAV-basis orders.** Rest USDC at a price measured from Chainlink NAV. Any wallet, or the keeper script, fills it day or night and earns a tip of up to 50 bps.
3. **Execution where the liquidity is.** Swaps and fills run on Aerodrome Slipstream: 33 CL pools across 13 stocks at block 68716518.

## The app

| Route | What you do there |
|---|---|
| `/` | See the multiplier trap, quote shares on the live pool, move a NAV ceiling |
| `/trade/[symbol]` | Instant swap or standing order, with basis chart and executable depth at $1K, $10K, $100K |
| `/markets` | Sortable table of every market: NAV, pool price, basis, depth, multiplier, Aave V4 collateral |
| `/markets/[symbol]` | Basis history, pools, corporate actions, liquidations, swap-level fill audit |
| `/orders` | Fill line by market, the public order book with a Fill button, your orders and receipts |
| `/developers` | ABI, TypeScript helper, Solidity interface and example, keeper |

Every figure on a page is read from Base at one block.

## What one swap enforces onchain

1. **Price ceiling before the swap.** `maxBasisBps` (-1000 to +500) against the Chainlink total-return NAV becomes the pool's `sqrtPriceLimitX96`.
2. **Price ceiling after the swap.** The realized USDC per token, fees included, is checked against the same limit.
3. **Share floor.** `minSharesOutWad` is measured in shares.
4. **Nothing left behind.** Unspent USDC returns to the buyer and stock goes straight from the pool to the buyer.

## Proven against Base mainnet state

- `contracts/test/ForkShareRoute.t.sol` runs the deploy script on a Base mainnet fork with real B20 tokens, Chainlink feeds, Aerodrome pools and USDC: buys $5 of every registered market, checks delivered value against NAV, and refuses a swap priced 10% under NAV with no USDC moved.
- `web/test/execute.fork.test.mjs` drives the TypeScript helper through approve and swap and checks the ERC-8021 suffix on the mined transaction.
- `web/test/keeper.fork.test.mjs` runs `keeper/fill.mjs` on two real orders: the one in range fills and pays the keeper exactly the tip, the one 5% under NAV is left untouched.
- `web/test/consistency.test.mjs` checks on live data that a buy never quotes better than spot, in every market.

Market snapshot at block 63743848 (`spikes/venue/quotes_63743848.json`): a $10,000 buy landed between -1.26% and +1.89% of Chainlink NAV across 13 stocks.

## Use it from your app

`web/src/lib/execute.ts` and `abi.ts` are framework free (viem and ox):

```ts
import { swapUsdcForShares } from "./execute.ts";

const { hash, sharesOutWad } = await swapUsdcForShares({
  publicClient, walletClient,
  router: SHAREROUTE_ADDRESS,
  stock: "0xb20000000000000000000078ee7ce2fE4908108C", // NVDAc
  usdcIn: 100_000000n,
  maxBasisBps: 50,
});
```

From Solidity, use `contracts/src/IShareRoute.sol`; `contracts/src/examples/ShareBuyer.sol` is a working caller.

## Run it

Contracts need Foundry 1.9.0 or later, which runs Base's B20 precompiles.

```bash
cd contracts && forge test                        # unit, fuzz, invariant and mainnet fork tests
cd web && npm install && npm run build            # production app
npm test                                          # add FORK_RPC_URL=<anvil> for the swap and keeper tests
NEXT_PUBLIC_SHAREROUTE_ADDRESS=0x... node keeper/fill.mjs --once --dry-run
```

`./scripts/mainnet-deploy.sh` deploys to Base, writes the address and deploy block into `.env` and the host, and redeploys the app.

## Layout

- `contracts/src/ShareRoute.sol`: share-exact swap and standing NAV-basis orders, EIP-1153 transient callback guard
- `contracts/script/Deploy.s.sol`: deploys and registers every market in `spikes/venue/markets.json`
- `web/`: Next.js 16 app, wagmi and viem, ERC-8021 builder code on every write
- `web/keeper/fill.mjs`: fills open orders the contract will accept
- `spikes/`: reproducible reads behind every market figure (`venue/venue.py`, `core/aave_v4.py`, `gap/recompute_fills.py`)
