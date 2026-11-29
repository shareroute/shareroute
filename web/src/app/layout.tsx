import type { Metadata, Viewport } from "next";
import { Instrument_Serif, JetBrains_Mono, Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const serif = Instrument_Serif({ weight: "400", style: ["normal", "italic"], subsets: ["latin"], variable: "--font-serif" });
const sans = Schibsted_Grotesk({ subsets: ["latin"], variable: "--font-sans" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "ShareRoute · 24/7 B20 Share-Exact Execution & NAV Basis Desk on Base",
  description: "Trade exact underlying shares of Coinbase B20 stock tokens on Base with corporate-action multiplier accounting, Aero Metaquoter depth routing, and onchain Chainlink NAV basis guards.",
};
export const viewport: Viewport = { themeColor: "#090b10" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
