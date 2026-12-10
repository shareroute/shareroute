// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ShareRoute} from "../src/ShareRoute.sol";
import {TokenDouble, FeedDouble, PoolDouble} from "./Doubles.sol";

contract ShareRouteTest is Test {
    uint256 constant T0 = 1_795_900_000;
    uint256 constant NVDA_FEED = 150e8;  // $150.00 per token (8 dec)
    uint256 constant SNDK_FEED = 680e8;  // $680.00 per token, multiplier 8.0 -> $85.00 per share
    uint96 constant WAD = 1e18;
    uint96 constant SNDK_MULT = 8e18;
    uint96 constant NVDA_MULT = 1_000537939576369400; // 1.0005379395763694e18

    ShareRoute public sr;
    TokenDouble public usdc;
    TokenDouble public nvdac;
    TokenDouble public sndkc;
    FeedDouble public nvdaFeed;
    FeedDouble public sndkFeed;
    PoolDouble public nvdaPool;
    PoolDouble public sndkPool;

    address admin = makeAddr("admin");
    address buyer = makeAddr("buyer");
    address keeper = makeAddr("keeper");

    function setUp() public {
        vm.warp(T0);
        usdc = new TokenDouble("USDC", 6);
        nvdac = new TokenDouble("NVDAc", 8);
        sndkc = new TokenDouble("SNDKc", 8);

        nvdaFeed = new FeedDouble();
        sndkFeed = new FeedDouble();
        // Live market session: feed updated 5 seconds ago (no weekend freeze needed)
        nvdaFeed.set(int256(NVDA_FEED), T0 - 5);
        sndkFeed.set(int256(SNDK_FEED), T0 - 5);

        sr = new ShareRoute(address(usdc), admin);
        nvdaPool = new PoolDouble(address(usdc), address(nvdac), address(nvdac), 459);
        sndkPool = new PoolDouble(address(usdc), address(sndkc), address(sndkc), 459);

        nvdac.mint(address(nvdaPool), 1e15);
        sndkc.mint(address(sndkPool), 1e15);

        _flat(nvdaPool, 149_50000000); // $149.50 (-33 bps vs $150 NAV)
        _flat(sndkPool, 681_70000000); // $681.70 (+25 bps vs $680 NAV)

        vm.startPrank(admin);
        nvdac.setMultiplier(NVDA_MULT);
        sr.setMarket(address(nvdac), address(nvdaFeed), address(nvdaPool), true);
        sndkc.setMultiplier(SNDK_MULT);
        sr.setMarket(address(sndkc), address(sndkFeed), address(sndkPool), true);
        vm.stopPrank();

        usdc.mint(buyer, 1_000_000e6);
        vm.prank(buyer);
        usdc.approve(address(sr), type(uint256).max);
    }

    function _sqrt(uint256 p8, bool usdcIsToken0) internal pure returns (uint160) {
        uint256 x192 = usdcIsToken0 ? Math.mulDiv(1e10, 1 << 192, p8) : Math.mulDiv(p8, 1 << 192, 1e10);
        return uint160(Math.sqrt(x192));
    }

    function _flat(PoolDouble p, uint256 p8) internal {
        uint160[] memory s = new uint160[](1);
        uint256[] memory c = new uint256[](1);
        s[0] = _sqrt(p8, p.token0() == address(usdc));
        c[0] = 1e15;
        p.setBands(s, c);
    }

    function test_live_weekday_swap_succeeds_with_positive_basis_cap() public {
        // SNDKc pool is at $681.70 (+25 bps over $680 NAV) + 4.59 bps fee = ~+30 bps.
        // With maxBasisBps = +50 (+0.50%), swap succeeds during live session (feed age = 5s)
        // and credits 8x shares per token via SNDK_MULT = 8e18.
        ShareRoute.Quote memory q = sr.quoteMarket(address(sndkc), 50);
        assertEq(q.navPerToken, 680e8);
        assertEq(q.navPerShare, 85e8); // $680 / 8 = $85 per underlying share
        assertEq(q.limitPerToken, 683_40000000); // $680 * 1.005

        vm.prank(buyer);
        (uint256 spent, uint256 stockOut, uint256 sharesOutWad) =
            sr.swapUsdcForShares(address(sndkc), 6_817e6, 50, 79e18);

        assertEq(spent, 6_817e6);
        assertGt(stockOut, 9_90000000); // ~9.995 SNDKc tokens
        assertEq(sharesOutWad, Math.mulDiv(stockOut, SNDK_MULT, 1e8));
        assertGt(sharesOutWad, 79_900000000000000000); // ~79.96 underlying shares
        // Realized price per token <= limitPerToken
        assertLe(spent * 1e16, q.limitPerToken * stockOut * 1e6);
    }

    function test_swap_reverts_when_pool_exceeds_basis_limit() public {
        // SNDKc pool is at +25 bps above NAV; setting maxBasisBps = +10 bps must revert
        _flat(sndkPool, 690e8); // +147 bps above $680 NAV
        vm.prank(buyer);
        vm.expectRevert(bytes("SPL"));
        sr.swapUsdcForShares(address(sndkc), 1_000e6, 10, 0);
    }

    function test_swap_reverts_on_hostile_skim_above_limit() public {
        // Pool quotes inside limit ($149.50 vs $150 NAV), but skims 2% of output so realized price exceeds $150
        nvdaPool.setHostile(200, 0);
        vm.prank(buyer);
        vm.expectRevert(ShareRoute.PriceAboveLimit.selector);
        sr.swapUsdcForShares(address(nvdac), 1_000e6, 0, 0);
    }

    function test_swap_reverts_on_insufficient_shares_out() public {
        vm.prank(buyer);
        vm.expectRevert(ShareRoute.InsufficientSharesOut.selector);
        sr.swapUsdcForShares(address(nvdac), 150e6, 0, 2e18); // $150 cannot buy 2 shares at $149.50
    }

    function test_partial_band_fill_refunds_unspent_usdc() public {
        uint160[] memory s = new uint160[](1);
        uint256[] memory c = new uint256[](1);
        s[0] = _sqrt(148e8, true);
        c[0] = 2e8; // only 2 NVDAc tokens available in band (~$296)
        nvdaPool.setBands(s, c);

        uint256 beforeUsdc = usdc.balanceOf(buyer);
        vm.prank(buyer);
        (uint256 spent, uint256 stockOut, uint256 sharesOutWad) =
            sr.swapUsdcForShares(address(nvdac), 1_000e6, 0, 1e18);

        assertLt(spent, 300e6);
        assertEq(usdc.balanceOf(buyer), beforeUsdc - spent);
        assertEq(nvdac.balanceOf(buyer), stockOut);
        assertEq(sharesOutWad, Math.mulDiv(stockOut, NVDA_MULT, 1e8));
    }

    function test_standing_order_24x7_zero_minSilence_fills_and_tips_keeper() public {
        // Standing order at -20 bps under NAV with minSilence = 0 (works during live weekday session!)
        vm.prank(buyer);
        uint256 id = sr.createOrder(address(nvdac), 10_000e6, -20, 10, uint40(T0 + 7 days), 0);

        // Pool is at $149.50 (-33 bps) + 4.59 bps fee = -28.4 bps <= -20 bps limit ($149.70)
        vm.prank(keeper);
        (uint256 spent, uint256 stockOut, uint256 sharesOutWad) = sr.fillOrder(id, 5_000e6);

        assertEq(spent, 5_000e6);
        assertGt(stockOut, 33e8);
        assertEq(sharesOutWad, Math.mulDiv(stockOut, NVDA_MULT, 1e8));
        assertEq(usdc.balanceOf(keeper), (spent * 10) / 10_000); // 5 USDC keeper tip

        // Buyer cancels remaining balance
        vm.prank(buyer);
        sr.cancelOrder(id);
        (,,,,,,,, uint256 rem) = sr.orders(id);
        assertEq(rem, 0);
    }

    function test_fill_uses_live_multiplier_after_corporate_action() public {
        vm.prank(buyer);
        uint256 id = sr.createOrder(address(nvdac), 1_000e6, 0, 0, uint40(T0 + 7 days), 0);
        nvdac.setMultiplier(2e18); // 2-for-1 split between order creation and fill
        vm.prank(keeper);
        (, uint256 stockOut, uint256 sharesOutWad) = sr.fillOrder(id, 1_000e6);
        assertEq(sharesOutWad, stockOut * 2e10);
    }

    function test_setMarket_rejects_token_without_multiplier() public {
        nvdac.setMultiplier(0);
        vm.prank(admin);
        vm.expectRevert(ShareRoute.BadMarket.selector);
        sr.setMarket(address(nvdac), address(nvdaFeed), address(nvdaPool), true);
    }

    function test_fuzz_multiplier_share_conversion_and_basis_limit(
        uint96 multWad,
        int16 basisBps,
        uint256 usdcIn
    ) public {
        multWad = uint96(bound(multWad, 0.1e18, 20e18));
        basisBps = int16(bound(basisBps, -500, 500));
        usdcIn = bound(usdcIn, 10e6, 50_000e6);

        nvdac.setMultiplier(multWad);

        ShareRoute.Quote memory q = sr.quoteMarket(address(nvdac), basisBps);
        // Set pool 20 bps below the limit so fee fits comfortably
        uint256 poolPrice = (q.limitPerToken * 9900) / 10_000;
        _flat(nvdaPool, poolPrice);

        vm.prank(buyer);
        (uint256 spent, uint256 stockOut, uint256 sharesOutWad) =
            sr.swapUsdcForShares(address(nvdac), usdcIn, basisBps, 0);

        assertLe(spent * 1e16, q.limitPerToken * stockOut * 1e6);
        assertEq(sharesOutWad, Math.mulDiv(stockOut, multWad, 1e8));
    }
}

contract ShareRouteHandler is Test {
    ShareRoute public sr;
    TokenDouble public usdc;
    TokenDouble public stock;
    FeedDouble public feed;
    PoolDouble public pool;
    address public buyer;
    address public keeper = makeAddr("invKeeper");

    uint256 public totalDeposited;
    uint256 public totalRefunded;
    uint256 public totalSpent;
    uint256 public totalTips;
    uint256[] public openIds;

    constructor(ShareRoute sr_, TokenDouble u_, TokenDouble s_, FeedDouble f_, PoolDouble p_, address b_) {
        sr = sr_;
        usdc = u_;
        stock = s_;
        feed = f_;
        pool = p_;
        buyer = b_;
    }

    function create(uint256 amount, int16 basisBps, uint16 tipBps) external {
        amount = bound(amount, 100e6, 10_000e6);
        basisBps = int16(bound(basisBps, -500, 300));
        tipBps = uint16(bound(tipBps, 0, 50));
        usdc.mint(buyer, amount);
        vm.startPrank(buyer);
        usdc.approve(address(sr), amount);
        uint256 id = sr.createOrder(address(stock), amount, basisBps, tipBps, uint40(block.timestamp + 3 days), 0);
        vm.stopPrank();
        openIds.push(id);
        totalDeposited += amount;
    }

    function fill(uint256 idx, uint256 usdcIn) external {
        if (openIds.length == 0) return;
        uint256 id = openIds[idx % openIds.length];
        (,,, int16 maxBasisBps, uint16 tipBps,,,, uint256 rem) = sr.orders(id);
        if (rem < 2e6) return;
        uint256 maxIn = (rem * 10_000) / (10_000 + tipBps);
        if (maxIn == 0) return;
        usdcIn = bound(usdcIn, 1e6, maxIn);

        uint256 beforeK = usdc.balanceOf(keeper);
        uint256 beforeS = stock.balanceOf(buyer);
        vm.prank(keeper);
        try sr.fillOrder(id, usdcIn) returns (uint256 spent, uint256 stockOut, uint256 sharesOutWad) {
            uint256 tip = usdc.balanceOf(keeper) - beforeK;
            totalSpent += spent;
            totalTips += tip;
            assertEq(stock.balanceOf(buyer) - beforeS, stockOut);
            uint256 limitP = (uint256(feed.answer()) * uint256(int256(10_000) + int256(maxBasisBps))) / 10_000;
            assertLe(spent * 1e16, limitP * stockOut * 1e6);
            assertGt(sharesOutWad, 0);
        } catch {}
    }

    function cancel(uint256 idx) external {
        if (openIds.length == 0) return;
        uint256 id = openIds[idx % openIds.length];
        (,,,,,,,, uint256 rem) = sr.orders(id);
        if (rem == 0) return;
        vm.prank(buyer);
        sr.cancelOrder(id);
        totalRefunded += rem;
    }
}

contract ShareRouteInvariantTest is StdInvariant, Test {
    ShareRoute sr;
    TokenDouble usdc;
    TokenDouble stock;
    FeedDouble feed;
    PoolDouble pool;
    ShareRouteHandler handler;
    address admin = makeAddr("invAdmin");
    address buyer = makeAddr("invBuyer");

    function setUp() public {
        vm.warp(1_795_900_000);
        usdc = new TokenDouble("USDC", 6);
        stock = new TokenDouble("NVDAc", 8);
        feed = new FeedDouble();
        feed.set(150e8, block.timestamp - 10);
        sr = new ShareRoute(address(usdc), admin);
        pool = new PoolDouble(address(usdc), address(stock), address(stock), 459);
        stock.mint(address(pool), 1e16);
        uint160[] memory s = new uint160[](1);
        uint256[] memory c = new uint256[](1);
        s[0] = uint160(Math.sqrt(Math.mulDiv(1e10, 1 << 192, 140e8)));
        c[0] = 1e16;
        pool.setBands(s, c);

        stock.setMultiplier(1_000537939576369400);
        vm.prank(admin);
        sr.setMarket(address(stock), address(feed), address(pool), true);

        handler = new ShareRouteHandler(sr, usdc, stock, feed, pool, buyer);
        targetContract(address(handler));
    }

    function invariant_escrow_conservation_and_basis_cap() public view {
        uint256 sumRem;
        uint256 n = sr.lastId();
        for (uint256 i = 1; i <= n; i++) {
            (,,,,,,,, uint256 r) = sr.orders(i);
            sumRem += r;
        }
        assertEq(usdc.balanceOf(address(sr)), sumRem);
        assertEq(handler.totalDeposited(), sumRem + handler.totalRefunded() + handler.totalSpent() + handler.totalTips());
    }
}
