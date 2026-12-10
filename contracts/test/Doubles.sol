// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

interface ISwapCallback {
    function uniswapV3SwapCallback(int256 amount0Delta, int256 amount1Delta, bytes calldata data) external;
}

/// ERC20 with chosen decimals and a recipient blocklist, standing in for a B20 transfer policy.
contract TokenDouble is ERC20 {
    uint8 private immutable _dec;
    mapping(address => bool) public blocked;
    uint256 public multiplier = 1e18; // B20 asset surface

    function setMultiplier(uint256 m) external {
        multiplier = m;
    }

    constructor(string memory n, uint8 d) ERC20(n, n) {
        _dec = d;
    }

    function decimals() public view override returns (uint8) {
        return _dec;
    }

    function mint(address to, uint256 v) external {
        _mint(to, v);
    }

    function setBlocked(address who, bool b) external {
        blocked[who] = b;
    }

    function _update(address from, address to, uint256 v) internal override {
        require(!blocked[to], "policy: recipient blocked");
        super._update(from, to, v);
    }
}

contract FeedDouble {
    uint8 public constant decimals = 8;
    int256 public answer;
    uint256 public updatedAt;

    function set(int256 a, uint256 u) external {
        answer = a;
        updatedAt = u;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (1, answer, updatedAt, updatedAt, 1);
    }
}

/// Concentrated-liquidity pool double with the Slipstream swap shape. Liquidity is a list of price bands; each
/// band sells up to a stock capacity at one sqrt price. A swap walks the bands from the current price while the
/// band price is still inside the sqrt price limit, pays the output first, then calls back, then checks payment.
contract PoolDouble {
    address public immutable token0;
    address public immutable token1;
    uint256 public immutable feePpm;
    address public immutable stock;
    bool public immutable stockIsToken1;

    uint160[] public bandSqrt;
    uint256[] public bandCap; // output-token capacity per band
    uint256 public skimBps; // hostile: deliver this share less output than priced
    uint256 public overAsk; // hostile: ask for this much more input in the callback

    constructor(address t0, address t1, address stock_, uint256 feePpm_) {
        token0 = t0;
        token1 = t1;
        stock = stock_;
        stockIsToken1 = stock_ == t1;
        feePpm = feePpm_;
    }

    function setBands(uint160[] memory sq, uint256[] memory caps) external {
        bandSqrt = sq;
        bandCap = caps;
    }

    function setHostile(uint256 skim, uint256 over) external {
        skimBps = skim;
        overAsk = over;
    }

    function swap(address recipient, bool zeroForOne, int256 amountSpecified, uint160 limit, bytes calldata data)
        external
        returns (int256 a0, int256 a1)
    {
        require(amountSpecified > 0, "AS");
        require(zeroForOne ? limit < bandSqrt[0] : limit > bandSqrt[0], "SPL");
        (uint256 used, uint256 out) = _walk(zeroForOne, limit, uint256(amountSpecified));
        out = (out * (10_000 - skimBps)) / 10_000;
        uint256 owed = used + overAsk;
        (a0, a1) = zeroForOne ? (int256(owed), -int256(out)) : (-int256(out), int256(owed));
        address outTok = zeroForOne ? token1 : token0;
        IERC20(outTok).transfer(recipient, out);
        IERC20 inTok = IERC20(zeroForOne ? token0 : token1);
        uint256 before = inTok.balanceOf(address(this));
        ISwapCallback(msg.sender).uniswapV3SwapCallback(a0, a1, data);
        require(inTok.balanceOf(address(this)) >= before + owed, "IIA");
    }

    function _walk(bool zeroForOne, uint160 limit, uint256 left) internal returns (uint256 used, uint256 out) {
        for (uint256 i; i < bandSqrt.length && left != 0; i++) {
            if (zeroForOne ? bandSqrt[i] <= limit : bandSqrt[i] >= limit) break;
            uint256 grossCap =
                Math.mulDiv(_inFor(bandCap[i], bandSqrt[i], zeroForOne), 1e6, 1e6 - feePpm, Math.Rounding.Ceil);
            uint256 g = left < grossCap ? left : grossCap;
            uint256 o = Math.min(_outFor((g * (1e6 - feePpm)) / 1e6, bandSqrt[i], zeroForOne), bandCap[i]);
            bandCap[i] -= o;
            used += g;
            out += o;
            left -= g;
        }
    }

    // price is token1 per token0 = sqrtP^2 / 2^192
    function _outFor(uint256 net, uint160 sq, bool zeroForOne) internal pure returns (uint256) {
        return zeroForOne
            ? Math.mulDiv(Math.mulDiv(net, sq, 1 << 96), sq, 1 << 96)
            : Math.mulDiv(Math.mulDiv(net, 1 << 96, sq), 1 << 96, sq);
    }

    function _inFor(uint256 out, uint160 sq, bool zeroForOne) internal pure returns (uint256) {
        return zeroForOne
            ? Math.mulDiv(Math.mulDiv(out, 1 << 96, sq), 1 << 96, sq, Math.Rounding.Ceil)
            : Math.mulDiv(Math.mulDiv(out, sq, 1 << 96), sq, 1 << 96, Math.Rounding.Ceil);
    }
}
