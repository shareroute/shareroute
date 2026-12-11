import type { Metadata, Viewport } from "next";
import { Gloock, JetBrains_Mono, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const serif = Gloock({ weight: "400", subsets: ["latin"], variable: "--font-serif" });
const sans = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-sans" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  metadataBase: new URL("https://shareroute-eight.vercel.app"),
  title: { default: "ShareRoute: buy exact shares on Base, capped against Chainlink NAV", template: "%s · ShareRoute" },
  description: "Swap USDC for Coinbase stock tokens on Base around the clock, counted in real shares, never above your limit from Chainlink NAV.",
};
export const viewport: Viewport = { themeColor: "#0a0c11" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
