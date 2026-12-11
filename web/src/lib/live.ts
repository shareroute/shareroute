"use client";
import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from "react";
import { readLive } from "./readLive.ts";
import type { Row } from "./types.ts";

const EVERY_MS = 12_000;

export function useLive(initial: Row[], initialBlock: number) {
  const [state, setState] = useState({ rows: initial, block: initialBlock, stale: false });
  useEffect(() => {
    let on = true;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const next = await readLive(initial);
        if (on) setState({ ...next, stale: false });
      } catch {
        if (on) setState((s) => ({ ...s, stale: true })); // keep the last good figures and say so
      }
    };
    tick();
    const t = setInterval(tick, EVERY_MS);
    return () => { on = false; clearInterval(t); };
  }, [initial]);
  return state;
}

type Live = ReturnType<typeof useLive>;
const LiveContext = createContext<Live | null>(null);

/** One poller for a page with several live blocks. */
export function LiveProvider({ rows, block, children }: { rows: Row[]; block: number; children: ReactNode }) {
  return createElement(LiveContext.Provider, { value: useLive(rows, block) }, children);
}

export function useShared(): Live {
  const live = useContext(LiveContext);
  if (!live) throw new Error("useShared needs a LiveProvider above it");
  return live;
}
