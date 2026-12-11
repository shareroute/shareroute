// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IShareRoute} from "../IShareRoute.sol";

/// Buys stock for the caller through ShareRoute and hands over the tokens and any unspent USDC.
contract ShareBuyer {
    using SafeERC20 for IERC20;

    IERC20 public immutable usdc;
    IShareRoute public immutable router;

    constructor(IERC20 usdc_, IShareRoute router_) {
        usdc = usdc_;
        router = router_;
    }

    function buy(address stock, uint256 usdcIn, int16 maxBasisBps, uint256 minSharesOutWad)
        external
        returns (uint256 sharesOutWad)
    {
        usdc.safeTransferFrom(msg.sender, address(this), usdcIn);
        usdc.forceApprove(address(router), usdcIn);
        uint256 spent;
        uint256 stockOut;
        // ShareRoute reverts above maxBasisBps from Chainlink NAV, or under minSharesOutWad shares.
        (spent, stockOut, sharesOutWad) = router.swapUsdcForShares(stock, usdcIn, maxBasisBps, minSharesOutWad);
        IERC20(stock).safeTransfer(msg.sender, stockOut);
        if (usdcIn > spent) usdc.safeTransfer(msg.sender, usdcIn - spent);
    }
}
