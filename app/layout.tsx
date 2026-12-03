import type { Metadata } from "next";
import Providers from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "CekDulu — Cek Token Sebelum Beli",
  description: "Paste a Solana token address. Get a plain-language verdict — HIJAU, KUNING, or MERAH — from live CoinGecko, DexScreener, and Solana data.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
