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

interface ICLPool {
    function token0() external view returns (address);
    function token1() external view returns (address);
    function swap(address recipient, bool zeroForOne, int256 amountSpecified, uint160 sqrtPriceLimitX96, bytes calldata data)
        external
        returns (int256 amount0, int256 amount1);
}

/// ShareRoute: 24/7 Share-Exact & NAV-Guarded B20 Execution + Standing Basis Orders on Base Aerodrome Slipstream.
/// Accounts for B20 corporate-action multipliers (shares = tokens * multiplierWad / 1e18) and enforces signed
/// basis limits (maxBasisBps relative to Chainlink total-return NAV) on both instant swaps and standing orders.
contract ShareRoute is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant MAX_FEED_AGE = 4 days;
    uint256 public constant MAX_EXPIRY = 30 days;
    int16 public constant MIN_BASIS_BPS = -1000; // -10.00% vs Chainlink NAV
    int16 public constant MAX_BASIS_BPS = 500;   // +5.00% max slippage above Chainlink NAV
    uint16 public constant MAX_TIP_BPS = 50;
    uint256 private constant BPS = 10_000;
    uint256 private constant WAD = 1e18;

    bytes32 private constant T_POOL = keccak256("ShareRoute.pool");
    bytes32 private constant T_TAG = keccak256("ShareRoute.tag");
    bytes32 private constant T_MAX_IN = keccak256("ShareRoute.maxIn");
    bytes32 private constant T_ZFO = keccak256("ShareRoute.zeroForOne");

    IERC20 public immutable USDC;
    uint8 public immutable USDC_DECIMALS;

    struct Market {
        address feed;
        address pool;
        uint96 multiplierWad; // 1e18 = 1.0 share per B20 token (e.g. SNDKc = 8e18)
        bool enabled;
    }

    struct Quote {
        uint256 navPerToken;
        uint256 navPerShare;
        uint256 limitPerToken;
        uint256 updatedAt;
        uint96 multiplierWad;
        uint8 feedDecimals;
    }

    struct Order {
        address owner;
        uint40 expiry;
        uint32 minSilence;
        int16 maxBasisBps;
        uint16 tipBps;
        address stock;
        address feed;
        address pool;
        uint96 multiplierWad;
        uint256 remaining;
    }

    mapping(address stock => Market) public markets;
    mapping(uint256 id => Order) public orders;
    uint256 public lastId;

    event MarketSet(address indexed stock, address feed, address pool, uint96 multiplierWad, bool enabled);
    event SwapExecuted(
        address indexed buyer,
        address indexed stock,
        address indexed pool,
        uint256 usdcSpent,
        uint256 stockOut,
        uint256 sharesOutWad,
        uint256 navAnswer,
        uint256 navUpdatedAt,
        int16 maxBasisBps
    );
    event OrderCreated(
        uint256 indexed id,
        address indexed owner,
        address indexed stock,
        uint256 usdcAmount,
        int16 maxBasisBps,
        uint16 tipBps,
        uint40 expiry,
        uint32 minSilence,
        address feed,
        address pool,
        uint96 multiplierWad
    );
    event OrderFilled(
        uint256 indexed id,
        uint256 usdcSpent,
        uint256 stockOut,
        uint256 sharesOutWad,
        uint256 navAnswer,
        uint256 navUpdatedAt
    );
    event OrderCancelled(uint256 indexed id, uint256 refund);
    event OrderExpired(uint256 indexed id, uint256 refund);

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
    error PriceAboveLimit();
    error InsufficientSharesOut();

    constructor(address usdc, address initialOwner) Ownable(initialOwner) {
        USDC = IERC20(usdc);
        USDC_DECIMALS = IERC20Metadata(usdc).decimals();
    }

    function setMarket(address stock, address feed, address pool, uint96 multiplierWad, bool enabled) external onlyOwner {
        if (enabled) {
            if (feed == address(0) || pool == address(0) || multiplierWad == 0) revert BadMarket();
            address t0 = ICLPool(pool).token0();
            address t1 = ICLPool(pool).token1();
            bool ok = (t0 == address(USDC) && t1 == stock) || (t1 == address(USDC) && t0 == stock);
            if (!ok) revert BadMarket();
        }
        markets[stock] = Market(feed, pool, multiplierWad, enabled);
        emit MarketSet(stock, feed, pool, multiplierWad, enabled);
    }

    function quoteMarket(address stock, int16 maxBasisBps) external view returns (Quote memory q) {
        Market memory m = markets[stock];
        if (!m.enabled) revert MarketDisabled();
        if (maxBasisBps < MIN_BASIS_BPS || maxBasisBps > MAX_BASIS_BPS) revert BadParams();
        return _quote(m.feed, m.multiplierWad, maxBasisBps, 0);
    }

    function tokensToSharesWad(address stock, uint256 tokenAmount) public view returns (uint256) {
        Market memory m = markets[stock];
        if (m.multiplierWad == 0) revert BadMarket();
        uint8 dec = IERC20Metadata(stock).decimals();
        return Math.mulDiv(tokenAmount, m.multiplierWad, 10 ** dec);
    }

    /// Instant 24/7 NAV-guarded swap: pulls up to usdcIn, swaps on the registered Aerodrome CL pool with both
    /// marginal sqrtPriceLimitX96 and realized-basis protection, refunds any unspent USDC, and verifies minSharesOut.
    function swapUsdcForShares(address stock, uint256 usdcIn, int16 maxBasisBps, uint256 minSharesOutWad)
        external
        nonReentrant
        returns (uint256 spent, uint256 stockOut, uint256 sharesOutWad)
    {
        Market memory m = markets[stock];
        if (!m.enabled) revert MarketDisabled();
        if (usdcIn == 0 || maxBasisBps < MIN_BASIS_BPS || maxBasisBps > MAX_BASIS_BPS) revert BadParams();

        Quote memory q = _quote(m.feed, m.multiplierWad, maxBasisBps, 0);
        USDC.safeTransferFrom(msg.sender, address(this), usdcIn);

        (spent, stockOut) = _swap(type(uint256).max, msg.sender, stock, m.pool, usdcIn, q);
        if (usdcIn > spent) {
            USDC.safeTransfer(msg.sender, usdcIn - spent);
        }

        sharesOutWad = Math.mulDiv(stockOut, m.multiplierWad, 10 ** IERC20Metadata(stock).decimals());
        if (sharesOutWad < minSharesOutWad) revert InsufficientSharesOut();

        _emitSwap(stock, m.pool, spent, stockOut, sharesOutWad, q, maxBasisBps);
    }

    function _emitSwap(
        address stock,
        address pool,
        uint256 spent,
        uint256 stockOut,
        uint256 sharesOutWad,
        Quote memory q,
        int16 maxBasisBps
    ) private {
        emit SwapExecuted(msg.sender, stock, pool, spent, stockOut, sharesOutWad, q.navPerToken, q.updatedAt, maxBasisBps);
    }

    /// Create a standing 24/7 or off-hours NAV-basis order (minSilence == 0 arms immediately during weekday sessions).
    function createOrder(
        address stock,
        uint256 usdcAmount,
        int16 maxBasisBps,
        uint16 tipBps,
        uint40 expiry,
        uint32 minSilence
    ) external nonReentrant returns (uint256 id) {
        Market memory m = markets[stock];
        if (!m.enabled) revert MarketDisabled();
        if (
            usdcAmount == 0 || maxBasisBps < MIN_BASIS_BPS || maxBasisBps > MAX_BASIS_BPS || tipBps > MAX_TIP_BPS
                || expiry <= block.timestamp || expiry > block.timestamp + MAX_EXPIRY || minSilence > MAX_FEED_AGE
        ) revert BadParams();

        id = ++lastId;
        orders[id] = Order(
            msg.sender, expiry, minSilence, maxBasisBps, tipBps, stock, m.feed, m.pool, m.multiplierWad, usdcAmount
        );
        USDC.safeTransferFrom(msg.sender, address(this), usdcAmount);
        emit OrderCreated(
            id, msg.sender, stock, usdcAmount, maxBasisBps, tipBps, expiry, minSilence, m.feed, m.pool, m.multiplierWad
        );
    }

    function fillOrder(uint256 id, uint256 usdcIn)
        external
        nonReentrant
        returns (uint256 spent, uint256 stockOut, uint256 sharesOutWad)
    {
        Order storage o = orders[id];
        if (o.remaining == 0) revert NotOpen();
        if (block.timestamp >= o.expiry) revert PastExpiry();
        uint256 maxCharge = usdcIn + Math.mulDiv(usdcIn, o.tipBps, BPS, Math.Rounding.Ceil);
        if (usdcIn == 0 || maxCharge > o.remaining) revert BadAmount();

        Quote memory q = _quote(o.feed, o.multiplierWad, o.maxBasisBps, o.minSilence);
        o.remaining -= maxCharge;
        (spent, stockOut) = _swap(id, o.owner, o.stock, o.pool, usdcIn, q);

        uint256 tip = (spent * o.tipBps) / BPS;
        o.remaining += maxCharge - spent - tip;
        sharesOutWad = Math.mulDiv(stockOut, o.multiplierWad, 10 ** IERC20Metadata(o.stock).decimals());

        emit OrderFilled(id, spent, stockOut, sharesOutWad, q.navPerToken, q.updatedAt);
        if (tip != 0) USDC.safeTransfer(msg.sender, tip);
    }

    function cancelOrder(uint256 id) external nonReentrant {
        Order storage o = orders[id];
        if (msg.sender != o.owner) revert NotOrderOwner();
        emit OrderCancelled(id, _refund(o));
    }

    function expireOrder(uint256 id) external nonReentrant {
        Order storage o = orders[id];
        if (block.timestamp < o.expiry) revert NotExpired();
        emit OrderExpired(id, _refund(o));
    }

    function uniswapV3SwapCallback(int256 amount0Delta, int256 amount1Delta, bytes calldata data) external {
        address pool = address(uint160(_tget(T_POOL)));
        if (pool == address(0) || msg.sender != pool || abi.decode(data, (uint256)) != _tget(T_TAG)) revert BadCallback();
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

    function _quote(address feedAddr, uint96 multiplierWad, int16 maxBasisBps, uint32 minSilence)
        private
        view
        returns (Quote memory q)
    {
        IFeed feed = IFeed(feedAddr);
        (, int256 a,, uint256 u,) = feed.latestRoundData();
        if (a <= 0 || u == 0 || u > block.timestamp) revert BadFeed();
        uint256 age = block.timestamp - u;
        if (age < minSilence) revert FeedTooFresh();
        if (age > MAX_FEED_AGE) revert FeedTooOld();
        q.navPerToken = uint256(a);
        q.multiplierWad = multiplierWad;
        q.navPerShare = Math.mulDiv(q.navPerToken, WAD, multiplierWad);
        uint256 factor = uint256(int256(BPS) + int256(maxBasisBps));
        q.limitPerToken = (q.navPerToken * factor) / BPS;
        q.updatedAt = u;
        q.feedDecimals = feed.decimals();
    }

    function _swap(
        uint256 tag,
        address recipient,
        address stockAddr,
        address poolAddr,
        uint256 usdcIn,
        Quote memory q
    ) private returns (uint256 spent, uint256 stockOut) {
        IERC20 stock = IERC20(stockAddr);
        uint8 stockDec = IERC20Metadata(stockAddr).decimals();
        uint256 usdcBefore = USDC.balanceOf(address(this));
        uint256 stockBefore = stock.balanceOf(recipient);
        _poolSwap(tag, recipient, stockDec, poolAddr, usdcIn, q);
        spent = usdcBefore - USDC.balanceOf(address(this));
        stockOut = stock.balanceOf(recipient) - stockBefore;
        if (spent == 0 || stockOut == 0) revert NoFill();
        uint256 lhs = spent * 10 ** (stockDec + q.feedDecimals);
        if (lhs > q.limitPerToken * stockOut * 10 ** USDC_DECIMALS) revert PriceAboveLimit();
    }

    function _poolSwap(
        uint256 tag,
        address recipient,
        uint8 stockDec,
        address poolAddr,
        uint256 usdcIn,
        Quote memory q
    ) private {
        (bool zeroForOne, uint160 limit) = _limit(ICLPool(poolAddr), stockDec, q.limitPerToken, q.feedDecimals);
        _tset(T_POOL, uint256(uint160(poolAddr)));
        _tset(T_TAG, tag);
        _tset(T_MAX_IN, usdcIn);
        _tset(T_ZFO, zeroForOne ? 1 : 0);
        ICLPool(poolAddr).swap(recipient, zeroForOne, SafeCast.toInt256(usdcIn), limit, abi.encode(tag));
        _tset(T_POOL, 0);
    }

    function _limit(ICLPool pool, uint8 stockDec, uint256 limitPerToken, uint8 feedDecimals)
        private
        view
        returns (bool zeroForOne, uint160 limit)
    {
        zeroForOne = pool.token0() == address(USDC);
        if (limitPerToken == 0) revert BadFeed();
        uint256 stockScale = 10 ** (stockDec + feedDecimals);
        uint256 usdcScale = 10 ** USDC_DECIMALS;
        if (zeroForOne) {
            uint256 x192 = Math.mulDiv(stockScale, 1 << 192, limitPerToken * usdcScale, Math.Rounding.Ceil);
            limit = SafeCast.toUint160(Math.sqrt(x192, Math.Rounding.Ceil));
        } else {
            uint256 x192 = Math.mulDiv(limitPerToken * usdcScale, 1 << 192, stockScale, Math.Rounding.Floor);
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
