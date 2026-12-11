import type { Metadata } from "next";
import { TradeView } from "@/components/app/TradeView";
import { getDesk } from "@/lib/data";
import { ticketInit, type Params } from "@/lib/ticket-params";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Trade",
  description: "Buy exact shares of Coinbase stock tokens on Base with a ceiling against Chainlink NAV, or leave a standing order.",
};

export default async function Trade({ searchParams }: { searchParams: Promise<Params> }) {
  const [desk, params] = await Promise.all([getDesk(), searchParams]);
  const symbol = desk.rows[0].symbol;
  return <TradeView key={symbol} desk={desk} symbol={symbol} init={ticketInit(params)} />;
}
