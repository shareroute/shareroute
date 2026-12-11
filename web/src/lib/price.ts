// Pure conversions shared by the server snapshot, the live browser reads and the keeper.

/** USDC per whole stock token from a Slipstream slot0 sqrtPriceX96. */
export function poolPrice(sqrtPriceX96: bigint, usdcIsToken0: boolean, stockDecimals: number): number {
  const sqrt = Number(sqrtPriceX96) / 2 ** 96;
  const raw = sqrt * sqrt;
  return usdcIsToken0 ? 10 ** (stockDecimals - 6) / raw : raw * 10 ** (stockDecimals - 6);
}

/** Percent that `price` sits above (positive) or under (negative) the Chainlink NAV. */
export const basisPct = (price: number, nav: number) => (price / nav - 1) * 100;

/** Lowest maxBasisBps that fills now, given the executable basis (percent) of the size. */
export const fillLineBps = (executableBasisPct: number) => Math.ceil(executableBasisPct * 100);
