// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// The part of ShareRoute another contract calls.
interface IShareRoute {
    function swapUsdcForShares(address stock, uint256 usdcIn, int16 maxBasisBps, uint256 minSharesOutWad)
        external
        returns (uint256 spent, uint256 stockOut, uint256 sharesOutWad);

    function createOrder(
        address stock,
        uint256 usdcAmount,
        int16 maxBasisBps,
        uint16 tipBps,
        uint40 expiry,
        uint32 minSilence
    ) external returns (uint256 id);

    function fillOrder(uint256 id, uint256 usdcIn)
        external
        returns (uint256 spent, uint256 stockOut, uint256 sharesOutWad);

    function cancelOrder(uint256 id) external;
}
