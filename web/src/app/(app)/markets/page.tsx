import type { Metadata } from "next";
import { MarketsView } from "@/components/app/MarketsView";
import { getDesk } from "@/lib/data";
import type { Params } from "@/lib/ticket-params";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Markets",
  description: "Every Coinbase stock token on Base with Chainlink NAV, pool price, basis, executable depth, multiplier and Aave V4 collateral.",
};

export default async function Markets({ searchParams }: { searchParams: Promise<Params> }) {
  const [desk, p] = await Promise.all([getDesk(), searchParams]);
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  return <MarketsView desk={desk} q={one(p.q)} sort={one(p.sort)} dir={one(p.dir)} />;
}
