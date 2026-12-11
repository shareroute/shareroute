/** Monogram tile for a B20 ticker. */
export function Ticker({ symbol, size = 28 }: { symbol: string; size?: number }) {
  return (
    <span className="mono-tile" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden>
      {symbol.replace(/c$/, "").slice(0, 2)}
    </span>
  );
}
