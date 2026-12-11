"use client";
// The size a visitor typed, quoted on the live pool at the same block as the figures around it.
import { useEffect, useState } from "react";
import { parseUnits, type Address } from "viem";
import { publicClient } from "./client.ts";
import { quoteBuy, quoteExactStock } from "./quote.ts";
import { basisPct } from "./price.ts";
import type { Row } from "./types.ts";

export type Unit = "shares" | "usdc";
export type Quote = {
  usdcIn: bigint; usdc: number; tokens: number; shares: number;
  avgPrice: number; basis: number; block: number;
};
export type QuoteState = { quote: Quote | null; loading: boolean; error: string | null };

export function useQuote(row: Row, unit: Unit, amount: string, block: number): QuoteState {
  const [state, setState] = useState<QuoteState>({ quote: null, loading: true, error: null });
  const pool = row.pool?.address as Address | undefined;
  const { multiplier, decimals, frozen } = row;

  // a new market or size clears the old answer; a new block replaces it in place
  useEffect(() => { setState({ quote: null, loading: true, error: null }); }, [pool, unit, amount]);

  useEffect(() => {
    let on = true;
    const n = Number(amount);
    if (!pool || !Number.isFinite(n) || n <= 0) {
      setState({ quote: null, loading: false, error: null });
      return;
    }
    const run = async () => {
      try {
        const q = unit === "usdc"
          ? await quoteBuy(publicClient, pool, parseUnits(n.toFixed(6), 6), BigInt(block))
          : await quoteExactStock(publicClient, pool, parseUnits((n / multiplier).toFixed(decimals), decimals), BigInt(block));
        const usdc = Number(q.usdcIn) / 1e6;
        const tokens = Number(q.stockOut) / 10 ** decimals;
        const avgPrice = usdc / tokens;
        if (on) {
          setState({
            quote: { usdcIn: q.usdcIn, usdc, tokens, shares: tokens * multiplier, avgPrice, basis: basisPct(avgPrice, frozen), block },
            loading: false, error: null,
          });
        }
      } catch {
        if (on) setState({ quote: null, loading: false, error: "The pool cannot quote this size right now. Try a smaller amount." });
      }
    };
    const debounce = setTimeout(run, 300);
    return () => { on = false; clearTimeout(debounce); };
  }, [pool, unit, amount, block, multiplier, decimals, frozen]);

  return state;
}
