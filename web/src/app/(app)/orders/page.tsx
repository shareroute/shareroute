import type { Metadata } from "next";
import { OrdersView } from "@/components/app/OrdersView";
import { getDesk } from "@/lib/data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Orders",
  description: "Your standing NAV-basis orders and receipts, and the public order book any wallet can fill for the tip.",
};

export default async function Orders() {
  return <OrdersView desk={await getDesk()} />;
}
