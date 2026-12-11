// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ShareRoute} from "../src/ShareRoute.sol";
import {IShareRoute} from "../src/IShareRoute.sol";
import {ShareBuyer} from "../src/examples/ShareBuyer.sol";
import {TokenDouble, FeedDouble, PoolDouble} from "./Doubles.sol";

/// The integration example published on /developers: another contract buys through ShareRoute.
contract ShareBuyerTest is Test {
    uint256 constant FEED = 150e8;
    address buyer = makeAddr("buyer");
    TokenDouble usdc;
    TokenDouble stock;
    ShareBuyer example;

    function setUp() public {
        vm.warp(1_795_900_000);
        usdc = new TokenDouble("USDC", 6);
        stock = new TokenDouble("NVDAc", 8);
        FeedDouble feed = new FeedDouble();
        feed.set(int256(FEED), block.timestamp - 5);
        ShareRoute sr = new ShareRoute(address(usdc), address(this));
        PoolDouble pool = new PoolDouble(address(usdc), address(stock), address(stock), 500);
        uint160[] memory s = new uint160[](1);
        uint256[] memory c = new uint256[](1);
        s[0] = uint160(Math.sqrt(Math.mulDiv(1e10, 1 << 192, FEED))); // pool at NAV, USDC is token0
        c[0] = 1e15;
        pool.setBands(s, c);
        stock.mint(address(pool), 1e15);
        sr.setMarket(address(stock), address(feed), address(pool), true);
        example = new ShareBuyer(IERC20(address(usdc)), IShareRoute(address(sr)));
        usdc.mint(buyer, 150e6);
        vm.prank(buyer);
        usdc.approve(address(example), 150e6);
    }

    function test_buy_delivers_shares_to_the_caller() public {
        vm.prank(buyer);
        uint256 shares = example.buy(address(stock), 150e6, 50, 0.99e18);
        assertGe(shares, 0.99e18);
        assertEq(stock.balanceOf(buyer) * 1e10, shares);
        assertEq(stock.balanceOf(address(example)), 0);
        assertEq(usdc.balanceOf(address(example)), 0);
    }

    function test_buy_reverts_above_the_basis_cap() public {
        vm.prank(buyer);
        vm.expectRevert();
        example.buy(address(stock), 150e6, -100, 0);
    }
}
