// US users are not eligible for Coinbase tokenized stocks: block by edge geo header, country.is as fallback.
const US = new Set(["US", "PR", "GU", "VI", "AS", "MP", "UM"]);
// Pages a US visitor may read: prices, markets and docs. Nothing on them sends a trade; /trade and /orders stay closed.
const READ_ONLY = /^\/($|markets(\/[A-Za-z0-9.]+)?$|developers$|icon\.svg$|opengraph-image[^/]*$)/;
export const readOnly = (pathname: string) => READ_ONLY.test(pathname);

const LOCAL = /^(::1|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::ffff:(127\.|10\.|192\.168\.))/;

export async function isBlocked(headers: Headers, fetcher: typeof fetch = fetch): Promise<boolean> {
  const edge = headers.get("x-vercel-ip-country") ?? headers.get("cf-ipcountry");
  if (edge) return US.has(edge.toUpperCase());
  const ip = headers.get("x-forwarded-for")?.split(",")[0].trim();
  if (!ip || LOCAL.test(ip)) return false; // local run: there is no public client address
  try {
    const res = await fetcher(`https://api.country.is/${encodeURIComponent(ip)}`, { signal: AbortSignal.timeout(2500) });
    const { country } = (await res.json()) as { country?: string };
    if (res.ok && country) return US.has(country.toUpperCase());
  } catch {
    // lookup failed: fall through to blocked
  }
  return true; // a public address whose country cannot be established stays out
}
