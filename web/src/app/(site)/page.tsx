import Link from "next/link";
import { CapChecker } from "@/components/site/CapChecker";
import { Faq } from "@/components/site/Faq";
import { HeroInstrument } from "@/components/site/HeroInstrument";
import { HowItWorks } from "@/components/site/HowItWorks";
import { LandingMarkets } from "@/components/site/Markets";
import { Reveal } from "@/components/site/Reveal";
import { Trap } from "@/components/site/Trap";
import { LiveProvider } from "@/lib/live";
import { Mark } from "@/components/Mark";
import { getDesk } from "@/lib/data";
import { compactUsd, dayLabel, int, pct } from "@/lib/format";

export const revalidate = 15;

const REPO = "https://github.com/shareroute/shareroute";
const HERO = ["SNDKc", "NVDAc", "AAPLc", "GOOGLc", "TSLAc"];

export default async function Landing() {
  const desk = await getDesk();
  const symbols = HERO.filter((s) => desk.rows.some((r) => r.symbol === s));
  const nonUnit = desk.rows.filter((r) => r.multiplier !== 1);
  const biggest = [...desk.rows].sort((a, b) => b.multiplier - a.multiplier)[0];
  const { low, high, block: basisBlock, time: basisTime } = desk.basisSnapshot;
  const fills = desk.fillsSummary;
  const pools = desk.rows.reduce((a, r) => a + r.poolCount, 0);
  const depth = desk.rows.reduce((a, r) => a + (r.pool?.liquidityUsd ?? 0), 0);
  const now10k = desk.rows.flatMap((r) => (r.quotes.usdc10k === null ? [] : [r.quotes.usdc10k]));

  const faq = [
    { q: "Why count in shares?", a: `A B20 stock token carries a corporate-action multiplier. Today ${nonUnit.length} of ${desk.rows.length} markets are not one share per token, and ${biggest.symbol} is ${biggest.multiplier}. ShareRoute reads the multiplier in the same transaction as your swap.` },
    { q: "What is the NAV?", a: "The Chainlink total-return feed Coinbase publishes for each token. It is the reference your ceiling is measured from, around the clock, including when the stock market is closed." },
    { q: "What if the pool is above my ceiling?", a: "The swap reverts and no USDC leaves your wallet. Leave a standing order instead and it executes once the pool reaches your price." },
    { q: "Who fills a standing order?", a: "Any wallet. A filler simulates the fill, sends it when the contract will accept it and earns the tip you chose, up to 50 bps of what was bought. The keeper script is in the repository." },
    { q: "Who holds my money?", a: "Swaps go from your wallet to the pool and the stock lands in your wallet in the same transaction. A standing order's USDC sits in the contract under your address until it fills or you cancel." },
    { q: "Who is it for?", a: `Holders of Coinbase stock tokens on Base outside the United States, including the ${int(desk.aaveSummary.borrowers)} wallets borrowing against ${compactUsd(desk.aaveSummary.totalCollateralUsd)} of them on Aave V4.` },
    { q: "Can my app call it?", a: "Yes. A framework-free TypeScript helper and a Solidity interface with a working example are on the Developers page." },
  ];

  return (
    <div className="site">
      <header className="site-head">
        <Mark />
        <nav aria-label="Main">
          <Link href="/trade">Trade</Link>
          <Link href="/markets">Markets</Link>
          <Link href="/orders">Orders</Link>
          <Link href="/developers">Developers</Link>
          <Link href="/trade" className="btn sm primary">Launch app</Link>
        </nav>
      </header>

      <main>
        <LiveProvider rows={desk.rows} block={desk.block}>
        <section className="hero">
          <div className="hero-copy">
            <h1>Buy shares, not tokens.</h1>
            <p>Share-exact buys across {pools} Aerodrome pools, with standing NAV orders a keeper fills 24/7.</p>
            <div className="hero-actions">
              <Link href="/trade" className="btn primary">Launch app</Link>
              <Link href="/developers" className="btn">Integrate it</Link>
            </div>
            <Trap />
          </div>
          <HeroInstrument symbols={symbols} />
        </section>

        <section className="proof" aria-labelledby="proof-h">
          <h2 id="proof-h">What a token price hides</h2>
          <div className="facts">
            <article>
              <b>{nonUnit.length} of {desk.rows.length}</b>
              <p>stock tokens are not one share each. One {biggest.symbol} is {biggest.multiplier} shares. <span className="src">{" "}<code>multiplier()</code> on each token, Base block {int(desk.block)}</span></p>
            </article>
            <article>
              <b>{pct(low.pct)} to {pct(high.pct)}</b>
              <p>is how far a $10,000 buy landed from Chainlink NAV, from {low.symbol} to {high.symbol}. Right now it runs {pct(Math.min(...now10k))} to {pct(Math.max(...now10k))}. <span className="src">{" "}<code>Metaquoter.quoteExactInputSingleV3</code> against <code>latestRoundData()</code>, block {int(basisBlock)}, {dayLabel(basisTime.slice(0, 10))}</span></p>
            </article>
            <article>
              <b>{fills.real1kFills2Pct} of {fills.totalSilences}</b>
              <p>off-hours stretches filled a $1,000 bid resting 2% under NAV. Execution has to work every hour. <span className="src">{" "}Aerodrome <code>Swap</code> events replayed by <a href={`${REPO}/blob/main/spikes/gap/recompute_fills.py`} target="_blank" rel="noreferrer">recompute_fills.py</a></span></p>
            </article>
          </div>
        </section>

        <section className="every" aria-labelledby="every-h">
          <h2 id="every-h">Execution where the liquidity is</h2>
          <p className="section-lead">Every swap and fill runs on Aerodrome Slipstream: {pools} pools across {desk.rows.length} stocks, {compactUsd(depth)} in the routed ones.</p>
          <LandingMarkets />
        </section>

        <section className="how" aria-labelledby="how-h">
          <h2 id="how-h">Three moves</h2>
          <HowItWorks expiry={desk.readAt + 7 * 86_400_000} />
        </section>

        <section className="guard" aria-label="What the contract enforces">
          <CapChecker />
          <ul className="enforced">
            <li><b>Before the swap</b>Your ceiling becomes the pool's own price limit.</li>
            <li><b>After the swap</b>The price you actually paid, fees included, is checked against it again.</li>
            <li><b>Share floor</b>Fewer shares than you asked for and the transaction reverts.</li>
            <li><b>Nothing left behind</b>Unspent USDC returns to you and stock goes straight from the pool to your wallet.</li>
          </ul>
        </section>

        <section className="questions">
          <Faq items={faq} />
        </section>
        </LiveProvider>
      </main>
      <Reveal selector=".site h2, .facts article, .mkts > div, .moves article, .split, .enforced li, .faq, .site-foot > *" />

      <footer className="site-foot">
        <span>Share-exact swaps on Base</span>
        <nav aria-label="Footer">
          <Link href="/trade">Trade</Link>
          <Link href="/markets">Markets</Link>
          <Link href="/orders">Orders</Link>
          <Link href="/developers">Developers</Link>
          <a href={REPO} target="_blank" rel="noreferrer">Source</a>
        </nav>
        <span>2026. Not offered to US persons.</span>
      </footer>
    </div>
  );
}
