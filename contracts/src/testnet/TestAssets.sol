// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// Base Sepolia test assets. Coinbase B20 stock tokens, Aerodrome Slipstream pools, USDC and Chainlink NAV feeds
/// do not exist on Base Sepolia, so ShareRoute is wired to these labelled stand-ins that expose the same interfaces
/// the router calls. None of them carry value.

/// "Test USD (Sepolia)": 6 decimals like USDC, open faucet capped per call.
contract TestUSD is ERC20 {
    uint256 public constant FAUCET_MAX = 100_000e6;

    constructor() ERC20("Test USD (Sepolia)", "tUSD") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function faucet(address to, uint256 amount) external {
        require(amount <= FAUCET_MAX, "faucet cap");
        _mint(to, amount);
    }
}

/// "Test <TICKER> share token (Sepolia)": 8 decimals and the B20 asset surface, multiplier() in 1e18 shares per token.
contract TestShareToken is ERC20, Ownable {
    uint256 public multiplier;

    constructor(string memory name_, string memory symbol_, uint256 multiplier_, address owner_)
        ERC20(name_, symbol_)
        Ownable(owner_)
    {
        multiplier = multiplier_;
    }

    function decimals() public pure override returns (uint8) {
        return 8;
    }

    function setMultiplier(uint256 m) external onlyOwner {
        multiplier = m;
    }

    function mint(address to, uint256 v) external onlyOwner {
        _mint(to, v);
    }
}

/// Chainlink-shaped NAV feed (8 decimals) the owner pushes; updatedAt is the block time of the push.
contract TestNavFeed is Ownable {
    uint8 public constant decimals = 8;
    string public description;
    int256 public answer;
    uint256 public updatedAt;

    constructor(string memory description_, int256 answer_, address owner_) Ownable(owner_) {
        description = description_;
        answer = answer_;
        updatedAt = block.timestamp;
    }

    function set(int256 a) external onlyOwner {
        answer = a;
        updatedAt = block.timestamp;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (1, answer, updatedAt, updatedAt, 1);
    }
}

interface ISwapCallback {
    function uniswapV3SwapCallback(int256 amount0Delta, int256 amount1Delta, bytes calldata data) external;
}

/// Slipstream-shaped pool (token0, token1, swap with sqrtPriceLimitX96 and callback). Liquidity is a list of price
/// bands: each band sells up to a capacity of its output token at one sqrt price, after the pool fee. The owner
/// sets the bands. The swap pays the output, calls back for the input, and checks it arrived.
contract TestPool is Ownable {
    address public immutable token0;
    address public immutable token1;
    uint256 public immutable feePpm;

    uint160[] public bandSqrt;
    uint256[] public bandCap;

    constructor(address a, address b, uint256 feePpm_, address owner_) Ownable(owner_) {
        (token0, token1) = a < b ? (a, b) : (b, a);
        feePpm = feePpm_;
    }

    function setBands(uint160[] memory sq, uint256[] memory caps) external onlyOwner {
        require(sq.length == caps.length && sq.length != 0, "bands");
        bandSqrt = sq;
        bandCap = caps;
    }

    function swap(address recipient, bool zeroForOne, int256 amountSpecified, uint160 limit, bytes calldata data)
        external
        returns (int256 a0, int256 a1)
    {
        require(amountSpecified > 0, "AS");
        require(zeroForOne ? limit < bandSqrt[0] : limit > bandSqrt[0], "SPL");
        (uint256 used, uint256 out) = _walk(zeroForOne, limit, uint256(amountSpecified));
        (a0, a1) = zeroForOne ? (int256(used), -int256(out)) : (-int256(out), int256(used));
        IERC20(zeroForOne ? token1 : token0).transfer(recipient, out);
        IERC20 inTok = IERC20(zeroForOne ? token0 : token1);
        uint256 before = inTok.balanceOf(address(this));
        ISwapCallback(msg.sender).uniswapV3SwapCallback(a0, a1, data);
        require(inTok.balanceOf(address(this)) >= before + used, "IIA");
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
