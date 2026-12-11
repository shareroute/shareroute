"use client";
import { useAccount, useDisconnect } from "wagmi";
import { short } from "@/lib/format";
import { WalletPicker } from "./WalletPicker";

export function Connect() {
  const { address, isConnected } = useAccount();
  const { disconnect } = useDisconnect();
  if (isConnected && address) {
    return <button className="btn sm ghost num" onClick={() => disconnect()} title="Disconnect">{short(address)}</button>;
  }
  return (
    <span style={{ display: "inline-flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
      <WalletPicker className="btn sm primary" />
    </span>
  );
}
