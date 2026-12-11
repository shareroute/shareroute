import { createPublicClient, fallback, http } from "viem";
import { base } from "viem/chains";
import { RPCS } from "./rpc.ts";

/** Read-only client for pages that work before a wallet is connected. */
export const publicClient = createPublicClient({
  chain: base,
  transport: fallback(RPCS.map((u) => http(u, { timeout: 12_000 }))),
});
