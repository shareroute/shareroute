export const usd = (n: number, d = 2) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: d, maximumFractionDigits: d });

export const compactUsd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });

export const pct = (n: number, d = 2) => (n > 0 ? "+" : n < 0 ? "\u2212" : "") + Math.abs(n).toFixed(d) + "%";

/** A percent basis shown in basis points. */
export const bps = (percent: number) => {
  const v = Math.round(percent * 100);
  return (v > 0 ? "+" : v < 0 ? "\u2212" : "") + Math.abs(v).toLocaleString("en-US") + " bps";
};

export const multiplier = (m: number) => (Number.isInteger(m) ? m.toFixed(2) : m.toFixed(6)) + "x";

export const int = (n: number) => n.toLocaleString("en-US");

export const short = (a: string) => a.slice(0, 6) + "\u2026" + a.slice(-4);

export function age(sec: number) {
  const h = sec / 3600;
  return h >= 1 ? `${h.toFixed(1)}h` : `${Math.max(0, Math.round(sec / 60))}m`;
}

export function until(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000));
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

export const etStamp = (ms: number) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms)) + " ET";

export const dayLabel = (iso: string | number) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(iso));
