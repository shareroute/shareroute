import type { Metadata } from "next";
import { CopyButton } from "@/components/CopyButton";
import { SHAREROUTE_ADDRESS, USDC, shareRouteAbi } from "@/lib/abi";
import { contractSource, keeperSource, libSource } from "@/lib/source";

export const metadata: Metadata = {
  title: "Developers",
  description: "Call ShareRoute from TypeScript or Solidity, read its ABI, and run a keeper that fills standing orders for the tip.",
};

const USAGE = `import { swapUsdcForShares } from "./execute.ts";

const { hash, sharesOutWad } = await swapUsdcForShares({
  publicClient,
  walletClient,
  router: SHAREROUTE_ADDRESS,
  stock: "0xb20000000000000000000078ee7ce2fE4908108C", // NVDAc
  usdcIn: 100_000000n, // 100 USDC
  maxBasisBps: 50,     // never more than 0.50% over Chainlink NAV
});`;

const KEEPER = `npm install viem ox

# keeper/fill.mjs beside src/lib/{abi,orders,rpc}.ts, then see what is fillable without sending
NEXT_PUBLIC_SHAREROUTE_ADDRESS=0x... node keeper/fill.mjs --once --dry-run

# fill and collect the tip
NEXT_PUBLIC_SHAREROUTE_ADDRESS=0x... KEEPER_PRIVATE_KEY=0x... node keeper/fill.mjs`;

function Code({ title, code }: { title: string; code: string }) {
  return (
    <div className="code">
      <div className="code-head"><span className="num">{title}</span><CopyButton text={code} /></div>
      <pre tabIndex={0}><code>{code}</code></pre>
    </div>
  );
}

export default function Developers() {
  const json = JSON.stringify(shareRouteAbi, null, 2);
  const lines = shareRouteAbi.filter((i) => i.type === "function").map((f) =>
    `${f.name}(${f.inputs.map((i) => `${i.type} ${i.name}`).join(", ")})`);
  return (
    <div className="docs">
      <aside className="docs-nav" aria-label="On this page">
        <a href="#contract">Interface and call</a>
        <a href="#typescript">TypeScript</a>
        <a href="#solidity">Solidity</a>
        <a href="#keeper">Keeper</a>
      </aside>
      <div className="docs-body">
        <h1>Share-exact buys inside your app</h1>
        <p className="lead-line">One call spends USDC, delivers a Coinbase stock token to the buyer, counts it in real shares and reverts above your limit from Chainlink NAV.</p>

        <section id="contract" className="panel">
          <header className="panel-head"><h2>Interface and call</h2><span className="num">Base, chain id 8453</span></header>
          <ul className="sigs num">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
          <CopyButton text={json} label="Copy ABI as JSON" />
          <p>This call is tested end to end against Base mainnet state: real B20 token, Chainlink feed, Aerodrome pool and USDC.</p>
          <Code title="your-app.ts" code={USAGE} />
          <dl className="lines num addresses">
            {SHAREROUTE_ADDRESS && <div><dt>ShareRoute</dt><dd><a href={`https://basescan.org/address/${SHAREROUTE_ADDRESS}`} target="_blank" rel="noreferrer">{SHAREROUTE_ADDRESS}</a></dd></div>}
            <div><dt>USDC</dt><dd><a href={`https://basescan.org/address/${USDC}`} target="_blank" rel="noreferrer">{USDC}</a></dd></div>
          </dl>
        </section>

        <section id="typescript" className="panel">
          <header className="panel-head"><h2>TypeScript</h2><span>viem and ox, no framework</span></header>
          <p>Copy <code>execute.ts</code> and <code>abi.ts</code>. The helper approves the exact amount, simulates, sets the share floor, adds the gas headroom Aerodrome needs and returns the amounts from the onchain event.</p>
          <Code title="execute.ts" code={libSource("execute.ts")} />
          <Code title="abi.ts" code={libSource("abi.ts")} />
        </section>

        <section id="solidity" className="panel">
          <header className="panel-head"><h2>Solidity</h2><span>Call it from your own contract</span></header>
          <Code title="IShareRoute.sol" code={contractSource("IShareRoute.sol")} />
          <Code title="ShareBuyer.sol" code={contractSource("ShareBuyer.sol")} />
        </section>

        <section id="keeper" className="panel">
          <header className="panel-head"><h2>Keeper</h2><span>Fill standing orders, earn the tip</span></header>
          <p>The keeper reads every open order, simulates the fill against the live pool and Chainlink NAV, and sends the ones the contract will accept. The order owner pays the tip, up to 50 bps of what was bought.</p>
          <Code title="shell" code={KEEPER} />
          <Code title="keeper/fill.mjs" code={keeperSource()} />
          <Code title="src/lib/orders.ts" code={libSource("orders.ts")} />
          <Code title="src/lib/rpc.ts" code={libSource("rpc.ts")} />
        </section>
      </div>
    </div>
  );
}
