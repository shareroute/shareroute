// Copies measured spike outputs into web/data so the app never carries hand-typed numbers.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const dst = join(here, "..", "data");
mkdirSync(dst, { recursive: true });

const files = [
  [join(root, "spikes", "gap", "out", "bid_backtest.json"), "bid_backtest.json"],
  [join(root, "spikes", "gap", "out", "discount.json"), "discount.json"],
  [join(root, "spikes", "gap", "out", "fills_recomputed.json"), "fills_recomputed.json"],
  [join(root, "spikes", "venue", "venue.json"), "venue.json"],
  [join(root, "spikes", "venue", "quotes.json"), "quotes.json"],
  [join(root, "spikes", "venue", "quotes_63743848.json"), "quotes_63743848.json"],
  [join(root, "spikes", "core", "aave_v4.json"), "aave_v4.json"],
  // sources published on /developers and the landing page
  [join(root, "contracts", "src", "ShareRoute.sol"), "ShareRoute.sol"],
  [join(root, "contracts", "src", "IShareRoute.sol"), "IShareRoute.sol"],
  [join(root, "contracts", "src", "examples", "ShareBuyer.sol"), "ShareBuyer.sol"],
];

for (const [from, name] of files) {
  const to = join(dst, name);
  if (existsSync(from)) {
    copyFileSync(from, to);
    console.log("copied", name);
  } else if (existsSync(to)) {
    console.log("source missing, keeping committed", name);
  } else {
    console.error("missing data file", name);
    process.exit(1);
  }
}
