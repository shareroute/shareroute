import type { TicketInit } from "@/components/app/Ticket";

export type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Ticket state from the URL, so a size and ceiling can be shared as a link. */
export function ticketInit(p: Params): TicketInit {
  const mode = one(p.mode) === "order" ? "order" : "swap";
  const unit = one(p.unit) === "usdc" ? "usdc" : "shares";
  const amount = /^\d{1,9}(\.\d{0,6})?$/.test(one(p.amount) ?? "") ? one(p.amount)! : unit === "usdc" ? "100" : "1";
  const cap = [0.5, 1, 2, 3].find((c) => c === Number(one(p.cap))) ?? (mode === "order" ? 1 : 0.5);
  return { mode, unit, amount, cap };
}
