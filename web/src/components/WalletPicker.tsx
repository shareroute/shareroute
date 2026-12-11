"use client";
import { useRef, useState } from "react";
import { useConnect, useConnectors } from "wagmi";
import { base } from "wagmi/chains";
import { walletList } from "@/lib/wallets";

export function WalletPicker({ className }: { className: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const connectors = useConnectors();
  const { connect, isPending, error } = useConnect();
  const wallets = open ? walletList(connectors, "ethereum" in window) : [];

  return (
    <>
      <button type="button" className={className} onClick={() => { setOpen(true); dialog.current?.showModal(); }}>
        {isPending ? "Opening wallet" : "Connect wallet"}
      </button>
      {error && <span className="wallet-error" role="alert">{error.message.split("\n")[0]}</span>}
      <dialog
        ref={dialog}
        className="wallets"
        aria-label="Choose a wallet"
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <div>
          <header>
            <strong>Connect a wallet on Base</strong>
            <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}>×</button>
          </header>
          <ul>
            {wallets.map((c) => {
              const [name, hint] =
                c.id === "coinbaseWalletSDK" ? ["Coinbase Wallet / Base Account", "Passkey, extension or the Coinbase app"]
                : c.id === "walletConnect" ? ["WalletConnect", "Scan with a mobile wallet"]
                : c.id === "injected" ? ["Browser wallet", "Detected in this browser"]
                : [c.name, "Installed"];
              return (
                <li key={c.uid}>
                  {/* the dialog sits in the top layer, so close it before a wallet opens its own modal */}
                  <button type="button" onClick={() => { dialog.current?.close(); connect({ connector: c, chainId: base.id }); }}>
                    {c.icon ? <img src={c.icon.trim()} alt="" width={28} height={28} /> : <i aria-hidden>{name[0]}</i>}
                    <b>{name}</b>
                    <small>{hint}</small>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </dialog>
    </>
  );
}
