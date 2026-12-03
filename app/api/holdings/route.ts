import { NextRequest, NextResponse } from "next/server";
import { isSolanaAddress } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RPC_URL = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const RPC_URLS = Array.from(new Set([RPC_URL, "https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"]));

// Optional wallet holdings lookup. Returns the connected wallet's balance
// of the checked token + USD value. PnL is NOT shown: cost basis is unknown
// without the user's buy history, and inventing one would be fabrication.
export async function GET(req: NextRequest) {
  const wallet = (req.nextUrl.searchParams.get("wallet") || "").trim();
  const mint = (req.nextUrl.searchParams.get("mint") || "").trim();
  if (!isSolanaAddress(wallet) || !isSolanaAddress(mint)) {
    return NextResponse.json({ error: "Invalid wallet or mint address." }, { status: 400 });
  }
  for (const rpcUrl of RPC_URLS) {
    try {
      const res = await fetch(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner",
          params: [wallet, { mint }, { encoding: "jsonParsed" }],
        }),
        signal: AbortSignal.timeout(8000),
      });
      const text = await res.text();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let json: any = null;
      try { json = JSON.parse(text); } catch { json = null; }
      if (!json || json.error) continue; // try next RPC
      const accounts = json.result?.value || [];
      if (accounts.length === 0) return NextResponse.json({ holds: false, balance: 0 });
      const amount = accounts[0]?.account?.data?.parsed?.info?.tokenAmount;
      return NextResponse.json({ holds: true, balance: Number(amount?.uiAmount || 0), decimals: amount?.decimals ?? null });
    } catch {
      continue; // try next RPC
    }
  }
  return NextResponse.json({ holds: false, error: "Solana RPC is busy right now, try again in a minute." }, { status: 200 });
}
