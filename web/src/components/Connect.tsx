"use client";
import { useDisconnect } from "wagmi";
import { useWallet } from "@/lib/useWallet";
import { short } from "@/lib/format";
import { WalletPicker } from "./WalletPicker";

export function Connect() {
  const { address, isConnected } = useWallet();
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
