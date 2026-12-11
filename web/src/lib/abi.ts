import { parseAbi } from "viem";

// ShareRoute (24/7 Share-Exact & NAV-Guarded B20 Execution + Standing Basis Orders)
export const shareRouteAbi = parseAbi([
  "function swapUsdcForShares(address stock, uint256 usdcIn, int16 maxBasisBps, uint256 minSharesOutWad) returns (uint256 spent, uint256 stockOut, uint256 sharesOutWad)",
  "function createOrder(address stock, uint256 usdcAmount, int16 maxBasisBps, uint16 tipBps, uint40 expiry, uint32 minSilence) returns (uint256 id)",
  "function fillOrder(uint256 id, uint256 usdcIn) returns (uint256 spent, uint256 stockOut, uint256 sharesOutWad)",
  "function cancelOrder(uint256 id)",
  "function expireOrder(uint256 id)",
  "function orders(uint256 id) view returns (address owner, uint40 expiry, uint32 minSilence, int16 maxBasisBps, uint16 tipBps, address stock, address feed, address pool, uint256 remaining)",
  "function lastId() view returns (uint256)",
  "function markets(address stock) view returns (address feed, address pool, bool enabled)",
  "error MarketDisabled()",
  "error PriceAboveLimit()",
  "error InsufficientSharesOut()",
  "error NoFill()",
  "error FeedTooOld()",
  "error BadParams()",
  "error NotOpen()",
  "error PastExpiry()",
  "error NotExpired()",
  "error NotOrderOwner()",
  "error BadAmount()",
  "error BadFeed()",
  "error FeedTooFresh()",
  "error BadCallback()",
  "error OverAsk()",
  "event SwapExecuted(address indexed buyer, address indexed stock, address indexed pool, uint256 usdcSpent, uint256 stockOut, uint256 sharesOutWad, uint256 navAnswer, uint256 navUpdatedAt, int16 maxBasisBps)",
  "event OrderCreated(uint256 indexed id, address indexed owner, address indexed stock, uint256 usdcAmount, int16 maxBasisBps, uint16 tipBps, uint40 expiry, uint32 minSilence, address feed, address pool)",
  "event OrderFilled(uint256 indexed id, uint256 usdcSpent, uint256 stockOut, uint256 sharesOutWad, uint256 navAnswer, uint256 navUpdatedAt)",
  "event OrderCancelled(uint256 indexed id, uint256 refund)",
  "event OrderExpired(uint256 indexed id, uint256 refund)",
]);

export const erc20Abi = parseAbi([
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 value) returns (bool)",
  "function balanceOf(address owner) view returns (uint256)",
]);

// Aerodrome's swap fee hook requires 250k gas still unspent after the swap (revert "IG"), and the first swap of a
// block costs more than the one the estimate ran against. Send the estimate plus this; unused gas is not charged.
export const HOOK_GAS_HEADROOM = 400_000n;

export const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" as const;
export const SHAREROUTE_ADDRESS = (process.env.NEXT_PUBLIC_SHAREROUTE_ADDRESS || undefined) as `0x${string}` | undefined;
export const DEPLOY_BLOCK = BigInt(process.env.NEXT_PUBLIC_SHAREROUTE_DEPLOY_BLOCK || 0);
