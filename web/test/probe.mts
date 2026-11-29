import { getDesk } from "../src/lib/data.ts";
const d = await getDesk();
console.log(d.block, d.market);
for (const r of d.rows) console.log(r.symbol, r.frozen, ((Date.now()/1000 - r.frozenAt)/3600).toFixed(1)+"h", r.pool?.source, r.pool?.price, r.discountPct?.toFixed(2), r.history.length);
