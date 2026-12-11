import { createConfig, fallback, http } from "wagmi";
import { base } from "wagmi/chains";
import { coinbaseWallet, injected, walletConnect } from "wagmi/connectors";
import { Attribution } from "ox/erc8021";

// ERC-8021 data suffix, appended to every transaction this app sends (docs.base.org Builder Codes).
const code = process.env.NEXT_PUBLIC_BUILDER_CODE;
export const DATA_SUFFIX = code ? Attribution.toDataSuffix({ codes: [code] }) : undefined;

export const config = createConfig({
  chains: [base],
  connectors: [
    coinbaseWallet({ appName: "ShareRoute" }),
    ...(process.env.NEXT_PUBLIC_WC_PROJECT_ID ? [walletConnect({ projectId: process.env.NEXT_PUBLIC_WC_PROJECT_ID, telemetryEnabled: false })] : []),
    injected(),
  ],
  transports: {
    [base.id]: fallback([
      ...(process.env.NEXT_PUBLIC_RPC_URL ? [http(process.env.NEXT_PUBLIC_RPC_URL)] : []),
      http("https://base-rpc.publicnode.com"),
      http("https://base.drpc.org"),
      http("https://1rpc.io/base"),
      http("https://mainnet.base.org"),
    ]),
  },
  ssr: true,
});
