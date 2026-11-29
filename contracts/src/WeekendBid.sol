// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

interface IFeed {
    function decimals() external view returns (uint8);
    function latestRoundData() external view returns (uint80, int256 answer, uint256, uint256 updatedAt, uint80);
}

/// Aerodrome Slipstream CLPool (Uniswap V3 layout). Callback name is the one the verified source uses.
interface ICLPool {
    function token0() external view returns (address);
    function token1() external view returns (address);
    function swap(address recipient, bool zeroForOne, int256 amountSpecified, uint160 sqrtPriceLimitX96, bytes calldata data)
        external
        returns (int256 amount0, int256 amount1);
}

/// A USDC bid pegged below the frozen Chainlink price of a stock token. The buyer's USDC stays in the
/// order until a DEX swap delivers stock to the buyer at or under the bid. The owner only lists markets.
contract WeekendBid is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_FEED_AGE = 4 days;
    uint256 public constant MAX_EXPIRY = 14 days;
    uint256 public constant MIN_DISCOUNT_BPS = 50;
    uint256 public constant MAX_DISCOUNT_BPS = 1000;
    uint256 public constant MAX_TIP_BPS = 50;
    uint256 private constant BPS = 10_000;

    // transient slots: the pool being called, the order being filled, the input cap, the swap direction
    bytes32 private constant T_POOL = keccak256("WeekendBid.pool");
    bytes32 private constant T_ID = keccak256("WeekendBid.id");
    bytes32 private constant T_MAX_IN = keccak256("WeekendBid.maxIn");
    bytes32 private constant T_ZFO = keccak256("WeekendBid.zeroForOne");

    IERC20 public immutable USDC;
    uint8 public immutable USDC_DECIMALS;

    struct Market {
        address feed;
        address pool;
        bool enabled;
    }

    struct Quote {
        uint256 answer;
        uint256 updatedAt;
        uint256 bid;
        uint8 feedDecimals;
    }

    struct Order {
        address owner;
        uint40 expiry;
        uint32 minSilence;
        uint16 discountBps;
        uint16 tipBps;
        address stock;
        address feed;
        address pool;
        uint256 remaining;
    }

    mapping(address stock => Market) public markets;
    mapping(uint256 id => Order) public orders;
    uint256 public lastId;

    event MarketSet(address indexed stock, address feed, address pool, bool enabled);
    event Created(
        uint256 indexed id,
        address indexed owner,
        address indexed stock,
        uint256 usdcAmount,
        uint16 discountBps,
        uint16 tipBps,
        uint40 expiry,
        uint32 minSilence,
        address feed,
        address pool
    );
    event Filled(uint256 indexed id, uint256 usdcSpent, uint256 stockOut, uint256 feedAnswer, uint256 feedUpdatedAt);
    event Cancelled(uint256 indexed id, uint256 refund);
    event Expired(uint256 indexed id, uint256 refund);

    error BadMarket();
    error MarketDisabled();
    error BadParams();
    error NotOpen();
    error PastExpiry();
    error NotExpired();
    error NotOrderOwner();
    error BadAmount();
    error BadFeed();
    error FeedTooFresh();
    error FeedTooOld();
    error BadCallback();
    error OverAsk();
    error NoFill();
    error PriceAboveBid();

    constructor(address usdc, address initialOwner) Ownable(initialOwner) {
        USDC = IERC20(usdc);
        USDC_DECIMALS = IERC20Metadata(usdc).decimals();
    }

    function setMarket(address stock, address feed, address pool, bool enabled) external onlyOwner {
        if (enabled) {
            address t0 = ICLPool(pool).token0();
            address t1 = ICLPool(pool).token1();
            bool ok = (t0 == address(USDC) && t1 == stock) || (t1 == address(USDC) && t0 == stock);
            if (!ok || feed == address(0)) revert BadMarket();
        }
        markets[stock] = Market(feed, pool, enabled);
        emit MarketSet(stock, feed, pool, enabled);
    }

    function create(address stock, uint256 usdcAmount, uint16 discountBps, uint16 tipBps, uint40 expiry, uint32 minSilence)
        external
        nonReentrant
        returns (uint256 id)
    {
        Market memory m = markets[stock];
        if (!m.enabled) revert MarketDisabled();
        if (
            usdcAmount == 0 || discountBps < MIN_DISCOUNT_BPS || discountBps > MAX_DISCOUNT_BPS || tipBps > MAX_TIP_BPS
                || expiry <= block.timestamp || expiry > block.timestamp + MAX_EXPIRY || minSilence > MAX_FEED_AGE
        ) revert BadParams();

        id = ++lastId;
        orders[id] = Order(msg.sender, expiry, minSilence, discountBps, tipBps, stock, m.feed, m.pool, usdcAmount);
        USDC.safeTransferFrom(msg.sender, address(this), usdcAmount);
        emit Created(id, msg.sender, stock, usdcAmount, discountBps, tipBps, expiry, minSilence, m.feed, m.pool);
    }

    /// Spend up to usdcIn of the order on the pool, only at or under the bid. Anyone may call and earns the tip.
    function fill(uint256 id, uint256 usdcIn) external nonReentrant {
        Order storage o = orders[id];
        if (o.remaining == 0) revert NotOpen();
        if (block.timestamp >= o.expiry) revert PastExpiry();
        uint256 maxCharge = usdcIn + Math.mulDiv(usdcIn, o.tipBps, BPS, Math.Rounding.Ceil);
        if (usdcIn == 0 || maxCharge > o.remaining) revert BadAmount();

        Quote memory q = _quote(o);
        o.remaining -= maxCharge;
        (uint256 spent, uint256 stockOut) = _swap(id, o, usdcIn, q);

        uint256 tip = (spent * o.tipBps) / BPS;
        o.remaining += maxCharge - spent - tip;
        emit Filled(id, spent, stockOut, q.answer, q.updatedAt);
        if (tip != 0) USDC.safeTransfer(msg.sender, tip);
    }

    function cancel(uint256 id) external nonReentrant {
        Order storage o = orders[id];
        if (msg.sender != o.owner) revert NotOrderOwner();
        emit Cancelled(id, _refund(o));
    }

    function expire(uint256 id) external nonReentrant {
        Order storage o = orders[id];
        if (block.timestamp < o.expiry) revert NotExpired();
        emit Expired(id, _refund(o));
    }

    function uniswapV3SwapCallback(int256 amount0Delta, int256 amount1Delta, bytes calldata data) external {
        address pool = address(uint160(_tget(T_POOL)));
        if (pool == address(0) || msg.sender != pool || abi.decode(data, (uint256)) != _tget(T_ID)) revert BadCallback();
        bool zeroForOne = _tget(T_ZFO) == 1;
        (int256 owed, int256 other) = zeroForOne ? (amount0Delta, amount1Delta) : (amount1Delta, amount0Delta);
        if (other > 0 || owed < 0 || uint256(owed) > _tget(T_MAX_IN)) revert OverAsk();
        if (owed != 0) USDC.safeTransfer(pool, uint256(owed));
    }

    function _refund(Order storage o) private returns (uint256 refund) {
        refund = o.remaining;
        if (refund == 0) revert NotOpen();
        o.remaining = 0;
        USDC.safeTransfer(o.owner, refund);
    }

    function _quote(Order storage o) private view returns (Quote memory q) {
        IFeed feed = IFeed(o.feed);
        (, int256 a,, uint256 u,) = feed.latestRoundData();
        if (a <= 0 || u == 0 || u > block.timestamp) revert BadFeed();
        uint256 age = block.timestamp - u;
        if (age < o.minSilence) revert FeedTooFresh();
        if (age > MAX_FEED_AGE) revert FeedTooOld();
        q.answer = uint256(a);
        q.updatedAt = u;
        q.bid = (q.answer * (BPS - o.discountBps)) / BPS;
        q.feedDecimals = feed.decimals();
    }

    /// Runs the swap and returns what actually moved, measured by balances. Reverts above the bid.
    function _swap(uint256 id, Order storage o, uint256 usdcIn, Quote memory q)
        private
        returns (uint256 spent, uint256 stockOut)
    {
        IERC20 stock = IERC20(o.stock);
        uint256 usdcBefore = USDC.balanceOf(address(this));
        uint256 stockBefore = stock.balanceOf(o.owner);
        _poolSwap(id, o, usdcIn, q);
        spent = usdcBefore - USDC.balanceOf(address(this));
        stockOut = stock.balanceOf(o.owner) - stockBefore;
        if (spent == 0 || stockOut == 0) revert NoFill();
        // spent / stockOut <= bid, in raw units: spent * 10^(ds+fd) <= bid * stockOut * 10^du
        uint256 lhs = spent * 10 ** (IERC20Metadata(o.stock).decimals() + q.feedDecimals);
        if (lhs > q.bid * stockOut * 10 ** USDC_DECIMALS) revert PriceAboveBid();
    }

    function _poolSwap(uint256 id, Order storage o, uint256 usdcIn, Quote memory q) private {
        (bool zeroForOne, uint160 limit) = _limit(ICLPool(o.pool), o.stock, q.bid, q.feedDecimals);
        _tset(T_POOL, uint256(uint160(o.pool)));
        _tset(T_ID, id);
        _tset(T_MAX_IN, usdcIn);
        _tset(T_ZFO, zeroForOne ? 1 : 0);
        ICLPool(o.pool).swap(o.owner, zeroForOne, SafeCast.toInt256(usdcIn), limit, abi.encode(id));
        _tset(T_POOL, 0);
    }

    /// sqrtPriceLimitX96 at which the pool's marginal price equals the bid. The pool price is token1 per token0
    /// in raw units, rounded so the limit never allows a worse marginal price. The pool fee is set per swap by a
    /// hook, so it is not modelled here: the post-swap check on the realised price covers it.
    function _limit(ICLPool pool, address stock, uint256 bid, uint8 feedDecimals)
        private
        view
        returns (bool zeroForOne, uint160 limit)
    {
        zeroForOne = pool.token0() == address(USDC);
        if (bid == 0) revert BadFeed();
        uint256 stockScale = 10 ** (IERC20Metadata(stock).decimals() + feedDecimals);
        uint256 usdcScale = 10 ** USDC_DECIMALS;
        if (zeroForOne) {
            // stock per usdc = 10^(ds+fd) / (b * 10^du); selling usdc lowers the price, round the limit up
            uint256 x192 = Math.mulDiv(stockScale, 1 << 192, bid * usdcScale, Math.Rounding.Ceil);
            limit = SafeCast.toUint160(Math.sqrt(x192, Math.Rounding.Ceil));
        } else {
            // usdc per stock = b * 10^du / 10^(ds+fd); selling usdc raises the price, round the limit down
            uint256 x192 = Math.mulDiv(bid * usdcScale, 1 << 192, stockScale, Math.Rounding.Floor);
            limit = SafeCast.toUint160(Math.sqrt(x192, Math.Rounding.Floor));
        }
    }

    function _tset(bytes32 slot, uint256 v) private {
        assembly ("memory-safe") {
            tstore(slot, v)
        }
    }

    function _tget(bytes32 slot) private view returns (uint256 v) {
        assembly ("memory-safe") {
            v := tload(slot)
        }
    }
}
