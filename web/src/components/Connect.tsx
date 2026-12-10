"use client";
import { useAccount, useConnect, useDisconnect } from "wagmi";
import { short } from "@/lib/format";

export function Connect() {
  const { address, isConnected } = useAccount();
  const { connectors, connect, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  if (isConnected && address) {
    return <button className="btn sm ghost num" onClick={() => disconnect()} title="Disconnect">{short(address)}</button>;
  }
  return (
    <span style={{ display: "inline-flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
      <button className="btn sm primary" disabled={isPending} onClick={() => connect({ connector: connectors[0] })}>
        {isPending ? "Opening wallet" : "Connect Coinbase Wallet"}
      </button>
      <button className="btn sm ghost" disabled={isPending} onClick={() => connect({ connector: connectors[1] })}>Browser wallet</button>
    </span>
  );
}
