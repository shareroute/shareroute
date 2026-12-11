import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketDetail } from "@/components/app/MarketDetail";
import { getDesk } from "@/lib/data";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ symbol: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { symbol } = await params;
  return { title: `${symbol} market`, description: `${symbol} basis history, Aerodrome pools, share multiplier and Aave V4 collateral on Base.` };
}

export default async function Market({ params }: Props) {
  const [desk, { symbol }] = await Promise.all([getDesk(), params]);
  const row = desk.rows.find((r) => r.symbol.toLowerCase() === symbol.toLowerCase());
  if (!row) notFound();
  return <MarketDetail desk={desk} symbol={row.symbol} />;
}
