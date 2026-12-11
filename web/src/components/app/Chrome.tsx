"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useBlockNumber } from "wagmi";
import { base } from "wagmi/chains";
import { int, short } from "@/lib/format";
import { SHAREROUTE_ADDRESS } from "@/lib/abi";
import { marketState } from "@/lib/market";
import { Connect } from "../Connect";
import { Mark } from "../Mark";

const NAV = [
  ["/trade", "Trade"],
  ["/markets", "Markets"],
  ["/orders", "Orders"],
  ["/developers", "Developers"],
] as const;

function Status() {
  const { data: block } = useBlockNumber({ chainId: base.id, watch: true, query: { refetchInterval: 12_000 } });
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => {
    const read = () => setOpen(marketState(Date.now()).open);
    read();
    const t = setInterval(read, 30_000);
    return () => clearInterval(t);
  }, []);
  return (
    <>
      <span className="chip hide-m">{open === null ? "US session" : open ? "US session open" : "US session closed"}</span>
      <span className="chip net">
        <i className={block ? "on" : ""} />
        Base <span className="num">{block ? int(Number(block)) : "connecting"}</span>
      </span>
    </>
  );
}

export function Chrome({ children }: { children: ReactNode }) {
  const path = usePathname();
  const links = NAV.map(([href, label]) => (
    <Link key={href} href={href} aria-current={path === href || path.startsWith(href + "/") ? "page" : undefined}>{label}</Link>
  ));
  return (
    <div className="app">
      <header className="bar">
        <Link href="/" aria-label="ShareRoute home"><Mark /></Link>
        <nav className="bar-nav" aria-label="Main">{links}</nav>
        <span className="grow" />
        <Status />
        <Connect />
      </header>
      <nav className="tabs-m" aria-label="Main">{links}</nav>
      <main className="page">{children}</main>
      <footer className="app-foot">
        <span>Quotes and prices read from Base</span>
        {SHAREROUTE_ADDRESS && (
          <a href={`https://basescan.org/address/${SHAREROUTE_ADDRESS}`} target="_blank" rel="noreferrer">ShareRoute {short(SHAREROUTE_ADDRESS)}</a>
        )}
        <Link href="/developers">Integrate</Link>
        <span>Not offered to US persons</span>
      </footer>
    </div>
  );
}
