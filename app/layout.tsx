import type { Metadata } from "next";
import Providers from "./providers";
import "./globals.css";

const title = "CekDulu — Check a Solana token before you buy it";
const description =
  "Paste a Solana token address or ticker. Get a plain-language verdict — HIJAU (green), KUNING (yellow), or MERAH (red) — with every risk factor and every point shown, from live CoinGecko, DexScreener, and Solana data.";

export const metadata: Metadata = {
  metadataBase: new URL("https://cek-token-solana.vercel.app"),
  title,
  description,
  openGraph: {
    title,
    description,
    url: "https://cek-token-solana.vercel.app",
    siteName: "CekDulu",
    type: "website",
    images: [{ url: "/screenshots/verdict-sol-desktop.png", alt: "CekDulu verdict for SOL — HIJAU, with the six-factor breakdown" }],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["/screenshots/verdict-sol-desktop.png"],
  },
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
