// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {ShareRoute} from "../src/ShareRoute.sol";

/// Deploys ShareRoute on Base and registers every market in spikes/venue/markets.json.
/// forge script script/Deploy.s.sol --rpc-url $BASE_RPC_URL --private-key $DEPLOYER_PRIVATE_KEY --broadcast
contract Deploy is Script {
    address public constant USDC = 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913;

    function run() external returns (ShareRoute sr) {
        require(block.chainid == 8453, "Base only");
        vm.startBroadcast();
        (, address deployer,) = vm.readCallers();
        sr = deploy(deployer);
        vm.stopBroadcast();
        console.log("ShareRoute", address(sr));
    }

    function deploy(address owner) public returns (ShareRoute sr) {
        sr = new ShareRoute(USDC, owner);
        string memory json = vm.readFile("../spikes/venue/markets.json");
        for (uint256 i; vm.keyExistsJson(json, _key(i, "stock")); i++) {
            sr.setMarket(
                vm.parseJsonAddress(json, _key(i, "stock")),
                vm.parseJsonAddress(json, _key(i, "feed")),
                vm.parseJsonAddress(json, _key(i, "pool")),
                true
            );
        }
    }

    function _key(uint256 i, string memory field) private pure returns (string memory) {
        return string.concat(".[", vm.toString(i), "].", field);
    }
}
