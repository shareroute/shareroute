// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, console} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ShareRoute, IFeed, IB20Asset} from "../src/ShareRoute.sol";
import {Deploy} from "../script/Deploy.s.sol";

/// Real Base mainnet state: real B20 tokens, Chainlink NAV feeds, Aerodrome Slipstream pools and USDC.
/// BASE_RPC_URL overrides the public endpoint. Needs Foundry >= 1.9.0 for B20 precompiles.
contract ForkShareRouteTest is Test {
    IERC20 constant USDC = IERC20(0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913);
    address constant WHALE = 0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb; // Morpho Blue
    address constant NVDA = 0xb20000000000000000000078ee7ce2fE4908108C;

    ShareRoute sr;
    string json;
    address buyer = makeAddr("shareroute-fork-buyer");

    function setUp() public {
        string memory url = vm.envOr("BASE_RPC_URL", string("https://mainnet.base.org"));
        uint256 blockNo = vm.envOr("FORK_BLOCK", uint256(0)); // pin to cache RPC reads
        if (blockNo == 0) vm.createSelectFork(url);
        else vm.createSelectFork(url, blockNo);
        Deploy d = new Deploy();
        sr = d.deploy(address(d));
        json = vm.readFile("../spikes/venue/markets.json");

        vm.prank(WHALE);
        USDC.transfer(buyer, 100e6);
        vm.prank(buyer);
        USDC.approve(address(sr), type(uint256).max);
    }

    function _swapFiveDollars(address stock) internal returns (uint256 shares) {
        uint256 usdcBefore = USDC.balanceOf(buyer);
        uint256 stockBefore = IERC20(stock).balanceOf(buyer);

        vm.prank(buyer);
        (uint256 spent, uint256 stockOut, uint256 sharesOut) = sr.swapUsdcForShares(stock, 5e6, 100, 0);

        assertEq(spent, 5e6, "spent");
        assertEq(usdcBefore - USDC.balanceOf(buyer), spent, "usdc delta");
        assertEq(IERC20(stock).balanceOf(buyer) - stockBefore, stockOut, "stock delta");
        assertEq(sharesOut, stockOut * IB20Asset(stock).multiplier() / 1e8, "live multiplier");

        // value received at NAV is within 1% of the $5 paid
        ShareRoute.Quote memory q = sr.quoteMarket(stock, 0);
        assertApproxEqRel(sharesOut * q.navPerShare / 1e20, 5e6, 0.01e18, "value at NAV");
        assertEq(USDC.balanceOf(address(sr)), 0, "router keeps nothing");
        return sharesOut;
    }

    function test_fork_swap_nvda() public {
        console.log("NVDAc sharesOutWad for $5", _swapFiveDollars(NVDA));
    }

    function test_fork_swap_aapl() public {
        address aapl;
        for (uint256 i; i < 13; i++) {
            string memory k = string.concat(".[", vm.toString(i), "]");
            if (keccak256(bytes(vm.parseJsonString(json, string.concat(k, ".symbol")))) == keccak256("AAPLc")) {
                aapl = vm.parseJsonAddress(json, string.concat(k, ".stock"));
            }
        }
        console.log("AAPLc sharesOutWad for $5", _swapFiveDollars(aapl));
    }

    function test_fork_swap_every_registered_market() public {
        for (uint256 i; i < 13; i++) {
            _swapFiveDollars(vm.parseJsonAddress(json, string.concat(".[", vm.toString(i), "].stock")));
        }
    }

    function test_fork_tight_basis_reverts() public {
        vm.prank(buyer);
        vm.expectRevert(bytes("SPL")); // pool trades above NAV - 10%, so the sqrt price limit refuses the swap
        sr.swapUsdcForShares(NVDA, 5e6, -1000, 0);
        assertEq(USDC.balanceOf(buyer), 100e6);
    }
}
