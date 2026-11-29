// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Vm} from "forge-std/Vm.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {WeekendBid} from "../src/WeekendBid.sol";
import {TokenDouble, FeedDouble, PoolDouble} from "./Doubles.sol";

contract Base is Test {
    uint256 constant T0 = 1_700_000_000;
    uint256 constant FEED_PRICE = 150e8; // USD per stock, 8 decimals
    uint160 constant NO_LIMIT_CAP = type(uint128).max;

    WeekendBid public wb;
    TokenDouble public usdc;
    TokenDouble public stock;
    FeedDouble public feed;
    PoolDouble public pool;

    address admin = makeAddr("admin");
    address public buyer = makeAddr("buyer");
    address keeper = makeAddr("keeper");
    address rando = makeAddr("rando");

    function setUp() public virtual {
        vm.warp(T0);
        usdc = new TokenDouble("USDC", 6);
        stock = new TokenDouble("NVDAc", 8);
        feed = new FeedDouble();
        feed.set(int256(FEED_PRICE), T0 - 20 hours);
        wb = new WeekendBid(address(usdc), admin);
        pool = new PoolDouble(address(usdc), address(stock), address(stock), 459);
        stock.mint(address(pool), 1e15);
        _flat(pool, 140e8);
        vm.prank(admin);
        wb.setMarket(address(stock), address(feed), address(pool), true);
        usdc.mint(buyer, 1_000_000e6);
        vm.prank(buyer);
        usdc.approve(address(wb), type(uint256).max);
    }

    // sqrt price (X96) of a USD-per-stock price p8 for a pool with usdc as token0 (stock per usdc) or token1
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

    function _create(uint256 amount, uint16 discountBps, uint16 tipBps, uint32 minSilence) internal returns (uint256) {
        vm.prank(buyer);
        return wb.create(address(stock), amount, discountBps, tipBps, uint40(T0 + 2 days), minSilence);
    }

    function _remaining(uint256 id) internal view returns (uint256 r) {
        (,,,,,,,, r) = wb.orders(id);
    }
}

contract WeekendBidTest is Base {
    function test_create_escrows_and_snapshots() public {
        uint256 id = _create(1000e6, 200, 10, 12 hours);
        assertEq(id, 1);
        assertEq(usdc.balanceOf(address(wb)), 1000e6);
        assertEq(usdc.balanceOf(buyer), 1_000_000e6 - 1000e6);
        (address o,,,,, address st, address fd, address pl, uint256 rem) = wb.orders(id);
        assertEq(o, buyer);
        assertEq(st, address(stock));
        assertEq(fd, address(feed));
        assertEq(pl, address(pool));
        assertEq(rem, 1000e6);
        // re-pointing the market does not touch an open order
        PoolDouble other = new PoolDouble(address(usdc), address(stock), address(stock), 0);
        vm.prank(admin);
        wb.setMarket(address(stock), address(feed), address(other), true);
        (,,,,,,, pl,) = wb.orders(id);
        assertEq(pl, address(pool));
        assertEq(usdc.balanceOf(address(wb)), 1000e6);
    }

    function test_create_param_bounds() public {
        vm.startPrank(buyer);
        address s = address(stock);
        vm.expectRevert(WeekendBid.BadParams.selector);
        wb.create(s, 1000e6, 49, 0, uint40(T0 + 1 days), 0);
        vm.expectRevert(WeekendBid.BadParams.selector);
        wb.create(s, 1000e6, 1001, 0, uint40(T0 + 1 days), 0);
        vm.expectRevert(WeekendBid.BadParams.selector);
        wb.create(s, 1000e6, 100, 51, uint40(T0 + 1 days), 0);
        vm.expectRevert(WeekendBid.BadParams.selector);
        wb.create(s, 1000e6, 100, 0, uint40(T0), 0);
        vm.expectRevert(WeekendBid.BadParams.selector);
        wb.create(s, 1000e6, 100, 0, uint40(T0 + 14 days + 1), 0);
        vm.expectRevert(WeekendBid.BadParams.selector);
        wb.create(s, 1000e6, 100, 0, uint40(T0 + 1 days), uint32(4 days + 1));
        vm.expectRevert(WeekendBid.BadParams.selector);
        wb.create(s, 0, 100, 0, uint40(T0 + 1 days), 0);
        wb.create(s, 1000e6, 50, 50, uint40(T0 + 14 days), uint32(4 days)); // all edges accepted
        wb.create(s, 1000e6, 1000, 0, uint40(T0 + 1), 0);
        vm.stopPrank();
        vm.expectRevert(WeekendBid.MarketDisabled.selector);
        wb.create(address(usdc), 1e6, 100, 0, uint40(T0 + 1 days), 0);
    }

    function test_only_owner_sets_markets_and_validates_pool() public {
        vm.prank(rando);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, rando));
        wb.setMarket(address(stock), address(feed), address(pool), true);

        PoolDouble wrong = new PoolDouble(address(usdc), address(usdc), address(usdc), 0);
        vm.prank(admin);
        vm.expectRevert(WeekendBid.BadMarket.selector);
        wb.setMarket(address(stock), address(feed), address(wrong), true);

        vm.prank(admin);
        wb.setMarket(address(stock), address(feed), address(pool), false);
        vm.prank(buyer);
        vm.expectRevert(WeekendBid.MarketDisabled.selector);
        wb.create(address(stock), 1000e6, 100, 0, uint40(T0 + 1 days), 0);
    }

    function test_owner_cannot_touch_escrow() public {
        uint256 id = _create(1000e6, 200, 0, 0);
        vm.startPrank(admin);
        wb.setMarket(address(stock), address(feed), address(pool), false);
        vm.expectRevert(WeekendBid.NotOrderOwner.selector);
        wb.cancel(id);
        vm.stopPrank();
        assertEq(usdc.balanceOf(address(wb)), 1000e6);
        assertEq(usdc.balanceOf(admin), 0);
    }

    function test_fill_below_bid_delivers_stock_to_order_owner() public {
        uint256 id = _create(2000e6, 200, 0, 12 hours); // bid = 150 * 0.98 = 147
        vm.expectEmit(true, false, false, false);
        emit WeekendBid.Filled(id, 0, 0, 0, 0);
        vm.prank(keeper);
        wb.fill(id, 1400e6);
        // pool sells at 140 less a 0.0459% fee: 1400 / 140 = 10 stock
        uint256 got = stock.balanceOf(buyer);
        assertApproxEqRel(got, 10e8, 0.001e18);
        assertEq(stock.balanceOf(keeper), 0);
        assertEq(_remaining(id), 600e6);
        assertEq(usdc.balanceOf(address(wb)), 600e6);
        assertEq(usdc.balanceOf(address(pool)), 1400e6);
        // realised price at or under the bid
        assertLe(uint256(1400e6) * 1e8 * 1e8, 147e8 * got * 1e6);
    }

    function test_filled_event_carries_feed_reading() public {
        uint256 id = _create(2000e6, 200, 0, 12 hours);
        vm.recordLogs();
        vm.prank(keeper);
        wb.fill(id, 1400e6);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        Vm.Log memory l = logs[logs.length - 1];
        assertEq(l.topics[0], WeekendBid.Filled.selector);
        (uint256 spent, uint256 out, uint256 ans, uint256 upd) = abi.decode(l.data, (uint256, uint256, uint256, uint256));
        assertEq(spent, 1400e6);
        assertEq(out, stock.balanceOf(buyer));
        assertEq(ans, FEED_PRICE);
        assertEq(upd, T0 - 20 hours);
    }

    function test_pool_price_above_bid_fills_nothing() public {
        uint256 id = _create(2000e6, 200, 0, 12 hours); // bid 147
        _flat(pool, 148e8);
        vm.prank(keeper);
        vm.expectRevert(bytes("SPL"));
        wb.fill(id, 1000e6);
        assertEq(_remaining(id), 2000e6);
        assertEq(stock.balanceOf(buyer), 0);
    }

    function test_pool_within_fee_of_bid_is_refused_by_realised_price() public {
        uint256 id = _create(2000e6, 200, 0, 12 hours); // bid 147, marginal 146.97, fee 0.0459% => 147.04
        _flat(pool, 146.97e8);
        vm.prank(keeper);
        vm.expectRevert(WeekendBid.PriceAboveBid.selector);
        wb.fill(id, 1000e6);
        _flat(pool, 146.8e8); // 146.8 / 0.999541 = 146.87
        vm.prank(keeper);
        wb.fill(id, 1000e6);
        assertEq(_remaining(id), 1000e6);
    }

    function test_price_limit_stops_the_walk_so_fill_is_partial() public {
        uint256 id = _create(3000e6, 200, 0, 12 hours); // bid 147
        uint160[] memory s = new uint160[](2);
        uint256[] memory c = new uint256[](2);
        s[0] = _sqrt(140e8, true);
        c[0] = 5e8; // 5 stock at 140
        s[1] = _sqrt(150e8, true); // above the bid: outside the limit
        c[1] = 1e15;
        pool.setBands(s, c);
        vm.prank(keeper);
        wb.fill(id, 3000e6);
        assertApproxEqRel(stock.balanceOf(buyer), 5e8, 0.0001e18);
        uint256 spent = 3000e6 - _remaining(id);
        assertApproxEqRel(spent, 700e6, 0.001e18);
        assertEq(usdc.balanceOf(address(pool)), spent);
        assertEq(usdc.balanceOf(address(wb)), _remaining(id));
    }

    function test_usdc_as_token1_orientation() public {
        PoolDouble p1 = new PoolDouble(address(stock), address(usdc), address(stock), 459);
        stock.mint(address(p1), 1e15);
        vm.prank(admin);
        wb.setMarket(address(stock), address(feed), address(p1), true);
        uint256 id = _create(5000e6, 200, 0, 12 hours); // bid 147
        _flat(p1, 148e8);
        vm.prank(keeper);
        vm.expectRevert(bytes("SPL"));
        wb.fill(id, 1000e6);
        _flat(p1, 140e8);
        vm.prank(keeper);
        wb.fill(id, 1400e6);
        assertApproxEqRel(stock.balanceOf(buyer), 10e8, 0.001e18);
        assertLe(uint256(1400e6) * 1e8 * 1e8, 147e8 * stock.balanceOf(buyer) * 1e6);
        // clipped by the limit on this orientation too
        uint160[] memory s = new uint160[](2);
        uint256[] memory c = new uint256[](2);
        s[0] = _sqrt(140e8, false);
        c[0] = 5e8;
        s[1] = _sqrt(150e8, false);
        c[1] = 1e15;
        p1.setBands(s, c);
        uint256 before = stock.balanceOf(buyer);
        vm.prank(keeper);
        wb.fill(id, 1500e6);
        assertApproxEqRel(stock.balanceOf(buyer) - before, 5e8, 0.0001e18);
        assertApproxEqRel(3600e6 - _remaining(id), 700e6, 0.001e18);
    }

    function test_min_silence_guard() public {
        feed.set(int256(FEED_PRICE), T0 - 11 hours);
        uint256 id = _create(2000e6, 200, 0, 12 hours);
        vm.prank(keeper);
        vm.expectRevert(WeekendBid.FeedTooFresh.selector);
        wb.fill(id, 1000e6);
        feed.set(int256(FEED_PRICE), T0 - 12 hours); // exactly minSilence is allowed
        vm.prank(keeper);
        wb.fill(id, 1000e6);
    }

    function test_max_feed_age_guard() public {
        uint256 id = _create(2000e6, 200, 0, 12 hours);
        feed.set(int256(FEED_PRICE), T0 - 4 days - 1);
        vm.prank(keeper);
        vm.expectRevert(WeekendBid.FeedTooOld.selector);
        wb.fill(id, 1000e6);
        feed.set(int256(FEED_PRICE), T0 - 4 days); // exactly MAX_FEED_AGE is allowed
        vm.prank(keeper);
        wb.fill(id, 1000e6);
    }

    function test_bad_feed_readings() public {
        uint256 id = _create(2000e6, 200, 0, 0);
        feed.set(0, T0 - 20 hours);
        vm.prank(keeper);
        vm.expectRevert(WeekendBid.BadFeed.selector);
        wb.fill(id, 1000e6);
        feed.set(-5, T0 - 20 hours);
        vm.prank(keeper);
        vm.expectRevert(WeekendBid.BadFeed.selector);
        wb.fill(id, 1000e6);
        feed.set(int256(FEED_PRICE), 0);
        vm.prank(keeper);
        vm.expectRevert(WeekendBid.BadFeed.selector);
        wb.fill(id, 1000e6);
        feed.set(int256(FEED_PRICE), T0 + 1);
        vm.prank(keeper);
        vm.expectRevert(WeekendBid.BadFeed.selector);
        wb.fill(id, 1000e6);
    }

    function test_callback_from_non_pool_reverts() public {
        _create(2000e6, 200, 0, 0);
        vm.prank(rando);
        vm.expectRevert(WeekendBid.BadCallback.selector);
        wb.uniswapV3SwapCallback(int256(1000e6), -1, abi.encode(uint256(1)));
        // even the order's own pool cannot pull funds outside a fill
        vm.prank(address(pool));
        vm.expectRevert(WeekendBid.BadCallback.selector);
        wb.uniswapV3SwapCallback(int256(1000e6), -1, abi.encode(uint256(1)));
        assertEq(usdc.balanceOf(address(wb)), 2000e6);
    }

    function test_pool_asking_for_more_than_the_fill_is_refused() public {
        uint256 id = _create(2000e6, 200, 0, 0);
        pool.setHostile(0, 1);
        vm.prank(keeper);
        vm.expectRevert(WeekendBid.OverAsk.selector);
        wb.fill(id, 1000e6);
        assertEq(_remaining(id), 2000e6);
        assertEq(usdc.balanceOf(address(pool)), 0);
    }

    function test_hostile_pool_short_delivery_is_rejected_by_post_check() public {
        uint256 id = _create(2000e6, 200, 0, 0); // bid 147, pool honest price 140
        pool.setHostile(1000, 0); // delivers 10% less stock: realised 155.6 USD
        vm.prank(keeper);
        vm.expectRevert(WeekendBid.PriceAboveBid.selector);
        wb.fill(id, 1000e6);
        assertEq(_remaining(id), 2000e6);
        assertEq(usdc.balanceOf(address(pool)), 0);
        assertEq(stock.balanceOf(buyer), 0);
    }

    function test_blocked_recipient_reverts_and_leaves_order_intact() public {
        uint256 id = _create(2000e6, 200, 10, 0);
        stock.setBlocked(buyer, true);
        vm.prank(keeper);
        vm.expectRevert(bytes("policy: recipient blocked"));
        wb.fill(id, 1000e6);
        assertEq(_remaining(id), 2000e6);
        assertEq(usdc.balanceOf(address(wb)), 2000e6);
        stock.setBlocked(buyer, false);
        vm.prank(keeper);
        wb.fill(id, 1000e6);
        assertGt(stock.balanceOf(buyer), 0);
    }

    function test_partial_fills_and_tip_accounting() public {
        uint256 id = _create(2000e6, 200, 50, 0);
        uint256 total = usdc.balanceOf(buyer) + usdc.balanceOf(address(wb));
        vm.prank(keeper);
        wb.fill(id, 1000e6); // tip 0.5% of 1000 = 5
        assertEq(usdc.balanceOf(keeper), 5e6);
        assertEq(_remaining(id), 2000e6 - 1005e6);
        // 995 left: 995 in plus its tip does not fit, 990 does
        vm.prank(keeper);
        vm.expectRevert(WeekendBid.BadAmount.selector);
        wb.fill(id, 995e6);
        vm.prank(rando);
        wb.fill(id, 990e6);
        assertEq(usdc.balanceOf(rando), 4.95e6);
        assertEq(_remaining(id), 995e6 - 994.95e6);
        vm.prank(buyer);
        wb.cancel(id);
        assertEq(usdc.balanceOf(address(wb)), 0);
        // nothing created or lost
        assertEq(
            usdc.balanceOf(buyer) + usdc.balanceOf(keeper) + usdc.balanceOf(rando) + usdc.balanceOf(address(pool)),
            total
        );
        assertEq(usdc.balanceOf(address(pool)), 1990e6);
    }

    function test_unspent_tip_returns_to_the_order_on_a_clipped_fill() public {
        uint256 id = _create(3000e6, 200, 50, 0);
        uint160[] memory s = new uint160[](2);
        uint256[] memory c = new uint256[](2);
        s[0] = _sqrt(140e8, true);
        c[0] = 5e8;
        s[1] = _sqrt(150e8, true);
        c[1] = 1e15;
        pool.setBands(s, c);
        vm.prank(keeper);
        wb.fill(id, 2900e6);
        uint256 spent = usdc.balanceOf(address(pool));
        assertEq(usdc.balanceOf(keeper), (spent * 50) / 10_000);
        assertEq(_remaining(id), 3000e6 - spent - usdc.balanceOf(keeper));
        assertEq(usdc.balanceOf(address(wb)), _remaining(id));
    }

    function test_cancel_refunds_and_is_owner_only() public {
        uint256 id = _create(1000e6, 200, 0, 0);
        vm.prank(rando);
        vm.expectRevert(WeekendBid.NotOrderOwner.selector);
        wb.cancel(id);
        uint256 before = usdc.balanceOf(buyer);
        vm.expectEmit(true, false, false, true);
        emit WeekendBid.Cancelled(id, 1000e6);
        vm.prank(buyer);
        wb.cancel(id);
        assertEq(usdc.balanceOf(buyer), before + 1000e6);
        assertEq(usdc.balanceOf(address(wb)), 0);
        vm.prank(buyer);
        vm.expectRevert(WeekendBid.NotOpen.selector);
        wb.cancel(id);
        vm.prank(keeper);
        vm.expectRevert(WeekendBid.NotOpen.selector);
        wb.fill(id, 1e6);
        vm.warp(T0 + 2 days);
        vm.expectRevert(WeekendBid.NotOpen.selector);
        wb.expire(id);
    }

    function test_expire_after_expiry_refunds_to_owner_and_blocks_fills() public {
        uint256 id = _create(1000e6, 200, 0, 0);
        vm.prank(rando);
        vm.expectRevert(WeekendBid.NotExpired.selector);
        wb.expire(id);
        vm.warp(T0 + 2 days - 1);
        vm.expectRevert(WeekendBid.NotExpired.selector);
        wb.expire(id);
        feed.set(int256(FEED_PRICE), T0 + 2 days - 1 - 20 hours);
        vm.warp(T0 + 2 days);
        feed.set(int256(FEED_PRICE), T0 + 2 days - 20 hours);
        vm.prank(keeper);
        vm.expectRevert(WeekendBid.PastExpiry.selector);
        wb.fill(id, 1e6);
        uint256 before = usdc.balanceOf(buyer);
        vm.expectEmit(true, false, false, true);
        emit WeekendBid.Expired(id, 1000e6);
        vm.prank(rando);
        wb.expire(id);
        assertEq(usdc.balanceOf(buyer), before + 1000e6);
        assertEq(usdc.balanceOf(rando), 0);
        assertEq(usdc.balanceOf(address(wb)), 0);
    }

    function test_fill_input_bounds() public {
        uint256 id = _create(1000e6, 200, 0, 0);
        vm.startPrank(keeper);
        vm.expectRevert(WeekendBid.BadAmount.selector);
        wb.fill(id, 0);
        vm.expectRevert(WeekendBid.BadAmount.selector);
        wb.fill(id, 1000e6 + 1);
        vm.expectRevert(WeekendBid.NotOpen.selector);
        wb.fill(99, 1e6);
        vm.stopPrank();
    }

    function test_full_fill_closes_the_order() public {
        uint256 id = _create(1000e6, 200, 0, 0);
        vm.prank(keeper);
        wb.fill(id, 1000e6);
        assertEq(_remaining(id), 0);
        assertEq(usdc.balanceOf(address(wb)), 0);
        vm.prank(buyer);
        vm.expectRevert(WeekendBid.NotOpen.selector);
        wb.cancel(id);
    }

    /// The owner never pays above the bid, whatever the pool price, discount, size or short delivery.
    function testFuzz_realised_price_never_above_bid(uint256 p8, uint16 disc, uint256 amt, uint16 skim, bool usdcIsToken0)
        public
    {
        p8 = bound(p8, 50e8, 300e8);
        disc = uint16(bound(disc, 50, 1000));
        amt = bound(amt, 1e6, 100_000e6);
        skim = uint16(bound(skim, 0, 2000));
        PoolDouble p = usdcIsToken0
            ? pool
            : new PoolDouble(address(stock), address(usdc), address(stock), 459);
        if (!usdcIsToken0) {
            stock.mint(address(p), 1e15);
            vm.prank(admin);
            wb.setMarket(address(stock), address(feed), address(p), true);
        }
        _flat(p, p8);
        p.setHostile(skim, 0);
        uint256 id = _create(100_000e6, disc, 0, 0);
        uint256 bid = (FEED_PRICE * (10_000 - disc)) / 10_000;
        uint256 usdcBefore = usdc.balanceOf(address(p));
        try wb.fill(id, amt) {
            uint256 spent = usdc.balanceOf(address(p)) - usdcBefore;
            uint256 got = stock.balanceOf(buyer);
            assertGt(got, 0);
            assertLe(spent * 1e8 * 1e8, bid * got * 1e6, "paid above bid");
            assertEq(usdc.balanceOf(address(wb)), _remaining(id));
        } catch {
            assertEq(_remaining(id), 100_000e6);
            assertEq(usdc.balanceOf(address(p)), usdcBefore);
            assertEq(stock.balanceOf(buyer), 0);
        }
    }
}

/// Drives random creates, fills, cancels and expiries; the checks run after every call sequence.
contract Handler is Base {
    uint256[] public ids;
    bool public overpaid;
    uint256 public fills;

    function init() external {
        setUp();
    }

    function create(uint256 amt, uint16 disc, uint16 tip, uint32 silence, uint256 life) external {
        amt = bound(amt, 1e6, 50_000e6);
        disc = uint16(bound(disc, 50, 1000));
        tip = uint16(bound(tip, 0, 50));
        silence = uint32(bound(silence, 0, 20 hours));
        life = bound(life, 1, 14 days);
        if (usdc.balanceOf(buyer) < amt) return;
        vm.prank(buyer);
        ids.push(wb.create(address(stock), amt, disc, tip, uint40(block.timestamp + life), silence));
    }

    function fill(uint256 idx, uint256 amt, uint256 p8, uint16 skim, uint256 age) external {
        if (ids.length == 0) return;
        uint256 id = ids[idx % ids.length];
        p8 = bound(p8, 100e8, 160e8);
        skim = uint16(bound(skim, 0, 1500));
        age = bound(age, 0, 5 days);
        amt = bound(amt, 1, 60_000e6);
        feed.set(int256(FEED_PRICE), block.timestamp - age);
        _flat(pool, p8);
        pool.setHostile(skim, 0);
        (,,, uint16 disc,,,,,) = wb.orders(id);
        uint256 bid = (FEED_PRICE * (10_000 - disc)) / 10_000;
        uint256 poolUsdc = usdc.balanceOf(address(pool));
        uint256 stockBefore = stock.balanceOf(buyer);
        vm.prank(keeper);
        try wb.fill(id, amt) {
            fills++;
            uint256 spent = usdc.balanceOf(address(pool)) - poolUsdc;
            uint256 got = stock.balanceOf(buyer) - stockBefore;
            if (spent * 1e8 * 1e8 > bid * got * 1e6) overpaid = true;
        } catch {}
    }

    function cancel(uint256 idx) external {
        if (ids.length == 0) return;
        vm.prank(buyer);
        try wb.cancel(ids[idx % ids.length]) {} catch {}
    }

    function expire(uint256 idx) external {
        if (ids.length == 0) return;
        try wb.expire(ids[idx % ids.length]) {} catch {}
    }

    function warp(uint256 dt) external {
        vm.warp(block.timestamp + bound(dt, 0, 3 days));
    }

    function sumRemaining() external view returns (uint256 sum) {
        for (uint256 i; i < ids.length; i++) sum += _remaining(ids[i]);
    }
}

contract WeekendBidInvariants is Test {
    Handler h;

    function setUp() public {
        h = new Handler();
        h.init();
        targetContract(address(h));
        bytes4[] memory sel = new bytes4[](5);
        sel[0] = Handler.create.selector;
        sel[1] = Handler.fill.selector;
        sel[2] = Handler.cancel.selector;
        sel[3] = Handler.expire.selector;
        sel[4] = Handler.warp.selector;
        targetSelector(FuzzSelector({addr: address(h), selectors: sel}));
    }

    /// The handler can reach a successful fill, so the invariants above are not checked on an idle contract.
    function test_handler_reaches_a_fill() public {
        h.create(10_000e6, 200, 10, 0, 1 days);
        h.fill(0, 5000e6, 100e8, 0, 1 days);
        assertEq(h.fills(), 1);
        assertGt(h.stock().balanceOf(h.buyer()), 0);
        assertEq(h.usdc().balanceOf(address(h.wb())), h.sumRemaining());
        assertFalse(h.overpaid());
    }

    function invariant_escrow_equals_open_remainders() public view {
        assertEq(h.usdc().balanceOf(address(h.wb())), h.sumRemaining());
    }

    function invariant_owner_never_pays_above_bid() public view {
        assertFalse(h.overpaid());
    }
}
