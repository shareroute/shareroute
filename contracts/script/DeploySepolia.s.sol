// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ShareRoute} from "../src/ShareRoute.sol";
import {ShareBuyer} from "../src/examples/ShareBuyer.sol";
import {IShareRoute} from "../src/IShareRoute.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TestUSD, TestShareToken, TestNavFeed, TestPool} from "../src/testnet/TestAssets.sol";

/// Base Sepolia deployment: test assets (tUSD, tSNDK with 8 shares per token, tNVDA), ShareRoute wired to them,
/// and a ShareBuyer. Prices: tSNDK NAV $680.00 / pool $681.70, tNVDA NAV $150.00 / pool $149.50.
/// forge script script/DeploySepolia.s.sol --rpc-url $RPC --private-key $DEPLOYER_PRIVATE_KEY --broadcast
contract DeploySepolia is Script {
    uint256 constant FEE_PPM = 459;
    string constant KEY = "sepolia";
    uint256 constant POOL_STOCK = 1e15; // 10,000,000 tokens of liquidity per pool

    function run() external {
        require(block.chainid == 84532, "Base Sepolia only");
        vm.startBroadcast();
        (, address deployer,) = vm.readCallers();

        TestUSD usd = new TestUSD();
        ShareRoute sr = new ShareRoute(address(usd), deployer);
        ShareBuyer buyer = new ShareBuyer(IERC20(address(usd)), IShareRoute(address(sr)));

        _market(sr, usd, "Test SNDK share token (Sepolia)", "tSNDK", 8e18, 680e8, 681_70000000, deployer);
        _market(sr, usd, "Test NVDA share token (Sepolia)", "tNVDA", 1_000537939576369400, 150e8, 149_50000000, deployer);
        vm.stopBroadcast();

        vm.serializeAddress(KEY, "ShareRoute", address(sr));
        vm.serializeAddress(KEY, "ShareBuyer", address(buyer));
        vm.serializeAddress(KEY, "tUSD", address(usd));
        vm.serializeUint(KEY, "deployBlock", block.number);
        string memory out = vm.serializeAddress(KEY, "owner", deployer);
        vm.writeJson(out, "./deployments/base-sepolia.json");
        console.log("ShareRoute", address(sr));
    }

    function _market(
        ShareRoute sr,
        TestUSD usd,
        string memory name,
        string memory symbol,
        uint256 mult,
        int256 nav,
        uint256 poolP8,
        address owner
    ) internal {
        TestShareToken t = new TestShareToken(name, symbol, mult, owner);
        TestNavFeed f = new TestNavFeed(string.concat(symbol, " / tUSD NAV (Sepolia test feed)"), nav, owner);
        TestPool p = new TestPool(address(usd), address(t), FEE_PPM, owner);
        t.mint(address(p), POOL_STOCK);
        uint160[] memory s = new uint160[](1);
        uint256[] memory c = new uint256[](1);
        s[0] = sqrtPrice(poolP8, p.token0() == address(usd));
        c[0] = POOL_STOCK;
        p.setBands(s, c);
        sr.setMarket(address(t), address(f), address(p), true);
        vm.serializeAddress(KEY, symbol, address(t));
        vm.serializeAddress(KEY, string.concat(symbol, "Feed"), address(f));
        vm.serializeAddress(KEY, string.concat(symbol, "Pool"), address(p));
    }

    /// sqrt(price) in Q96 where price is token1 per token0 and the stock price is poolP8 / 1e8 USD per 8-decimal token.
    function sqrtPrice(uint256 p8, bool usdIsToken0) public pure returns (uint160) {
        uint256 x192 = usdIsToken0 ? Math.mulDiv(1e10, 1 << 192, p8) : Math.mulDiv(p8, 1 << 192, 1e10);
        return uint160(Math.sqrt(x192));
    }
}
