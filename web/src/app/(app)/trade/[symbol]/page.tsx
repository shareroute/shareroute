import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TradeView } from "@/components/app/TradeView";
import { getDesk } from "@/lib/data";
import { ticketInit, type Params } from "@/lib/ticket-params";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ symbol: string }>; searchParams: Promise<Params> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { symbol } = await params;
  return { title: `Trade ${symbol}`, description: `Share-exact ${symbol} buys on Base, capped against Chainlink NAV.` };
}

export default async function TradeSymbol({ params, searchParams }: Props) {
  const [desk, { symbol }, query] = await Promise.all([getDesk(), params, searchParams]);
  const row = desk.rows.find((r) => r.symbol.toLowerCase() === symbol.toLowerCase());
  if (!row) notFound();
  return <TradeView key={row.symbol} desk={desk} symbol={row.symbol} init={ticketInit(query)} />;
}
