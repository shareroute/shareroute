"use client";
import { useEffect, useState } from "react";
import { useAccount } from "wagmi";

/** useAccount that matches the server render until mounted: a restored wallet can arrive before a page has hydrated. */
export function useWallet() {
  const account = useAccount();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted
    ? { address: account.address, isConnected: account.isConnected, chainId: account.chainId }
    : { address: undefined, isConnected: false, chainId: undefined };
}
