"use client";
import { useLive } from "@/lib/live";
import type { Desk } from "@/lib/types";
import { FillLine } from "./FillLine";
import { MyOrders } from "./MyOrders";
import { OpenBook } from "./OpenBook";
import { Receipts } from "./Receipts";

export function OrdersView({ desk }: { desk: Desk }) {
  const { rows, block } = useLive(desk.rows, desk.block);
  return (
    <>
      <FillLine rows={rows} block={block} />
      <section className="panel" id="book">
        <header className="panel-head"><h2>Open order book</h2><span>Every order, any filler</span></header>
        <OpenBook rows={rows} />
      </section>
      <section className="panel">
        <header className="panel-head"><h2>My standing orders</h2></header>
        <MyOrders rows={rows} />
      </section>
      <section className="panel">
        <header className="panel-head"><h2>My receipts</h2></header>
        <Receipts rows={rows} />
      </section>
    </>
  );
}
