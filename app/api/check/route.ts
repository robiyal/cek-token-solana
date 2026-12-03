import { NextRequest, NextResponse } from "next/server";
import { scoreToken } from "@/lib/score";
import { parsePools, parseTopHolders } from "@/lib/coingecko-parse";
import { isSolanaAddress, isTicker } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// CoinGecko access: no key -> public demo host (api.coingecko.com).
// With COINGECKO_API_KEY set -> Pro host, key sent server-side only.
// The key NEVER reaches the browser: this route runs on the server.
const CG_KEY = process.env.COINGECKO_API_KEY || "";
const CG_BASE = CG_KEY
  ? "https://pro-api.coingecko.com/api/v3"
  : "https://api.coingecko.com/api/v3";
const CG_HEADERS: Record<string, string> = CG_KEY
  ? { "x-cg-pro-api-key": CG_KEY }
  : {};

const RPC_URL = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
// Public RPCs rate-limit getAccountInfo (429) under burst load, so try the
// configured URL first, then fall back to other free public RPCs.
const RPC_URLS = Array.from(new Set([RPC_URL, "https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"]));

async function fetchJson(url: string, init?: RequestInit, timeoutMs = 12000) {
  // Never throw: an upstream timeout or network stall degrades to "no
  // data" for that source instead of 500ing the whole check. From this VM
  // the egress proxy sometimes hangs a fetch at CONNECT (verified 3 Dec
  // 2026: every check 500ed on TimeoutError while direct curls to the same
  // hosts answered in <1s). The handler already scores with partial data
  // and returns a clean 404 JSON when all three sources fail.
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    return { ok: false, status: 0, json: null };
  }
  const text = await res.text();
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return { ok: res.ok, status: res.status, json };
}

// Short in-memory cache (60s) for the CoinGecko token endpoint: the public
// demo tier rate-limits hard, and a judge clicking the same token twice
// should not burn two calls.
const cgTokenCache = new Map<string, { at: number; json: unknown }>();
async function fetchCgToken(address: string) {
  const hit = cgTokenCache.get(address);
  if (hit && Date.now() - hit.at < 60_000) return hit.json;
  const r = await fetchJson(`${CG_BASE}/onchain/networks/solana/tokens/${address}`, { headers: CG_HEADERS });
  if (r.ok) cgTokenCache.set(address, { at: Date.now(), json: r.json });
  return r.json;
}

// The CoinGecko demo tier rate-limits bursts (429). A single retry after
// a short wait rescues transient 429s on the ticker path — verified
// 3 Dec 2026: without it, a 429 on search/detail drops ticker resolution
// to the DexScreener fallback, which can pick a copycat (ticker WIF
// resolved to a 23h-old fake, ticker USDC to a bridged variant).
async function fetchCgWithRetry(url: string, init?: RequestInit) {
  const r = await fetchJson(url, init);
  if (r.status === 429) {
    await new Promise((res) => setTimeout(res, 3000));
    return fetchJson(url, init);
  }
  return r;
}

async function rpc(method: string, params: unknown[]) {
  const body = { jsonrpc: "2.0", id: 1, method, params };
  for (const url of RPC_URLS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(8000),
        });
        const text = await res.text();
        let json: { error?: { code?: number; message?: string }; result?: unknown } | null = null;
        try { json = JSON.parse(text); } catch { json = null; }
        if (!json) continue; // empty/blocked response: try next RPC
        if (json.error) {
          if ((json.error.code === 429 || json.error.code === -32005) && attempt === 0) {
            await new Promise((r) => setTimeout(r, 1200));
            continue;
          }
          break; // non-rate-limit error: try next RPC
        }
        return { result: json.result };
      } catch {
        if (attempt === 0) { await new Promise((r) => setTimeout(r, 1200)); continue; }
        break; // try next RPC
      }
    }
  }
  return { error: "Solana RPC unavailable" };
}

type DexPair = {
  dexId?: string;
  pairAddress?: string;
  baseToken?: { address?: string; name?: string; symbol?: string };
  priceUsd?: string;
  priceChange?: { h24?: number };
  liquidity?: { usd?: number };
  volume?: { h24?: number };
  txns?: { h24?: { buys?: number; sells?: number } };
  pairCreatedAt?: number;
  fdv?: number | null;
  marketCap?: number | null;
};

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  if (!q) return NextResponse.json({ error: "Paste a Solana token address or ticker." }, { status: 400 });

  let address = "";
  let resolvedFromTicker: string | null = null;

  if (isSolanaAddress(q)) {
    address = q;
  } else if (isTicker(q)) {
    // Resolve ticker -> address. First try CoinGecko search + coin detail:
    // the coin's platforms.solana is the canonical mint, which beats
    // copycats (verified: DexScreener search for "SOL" returns fake
    // "Solana" tokens with $2B of idle liquidity and $54 of volume).
    // SOL itself is the native coin, so it maps to the canonical wrapped
    // SOL mint. If CoinGecko has no Solana mint for the ticker, fall back
    // to DexScreener search ranked by total 24h volume across all pairs.
    const WSOL = "So11111111111111111111111111111111111111112";
    let resolved = false;
    try {
      const s = await fetchCgWithRetry(`${CG_BASE}/search?query=${encodeURIComponent(q)}`, { headers: CG_HEADERS });
      const coins = ((s.json as { coins?: Array<{ id?: string; symbol?: string; name?: string }> } | null)?.coins || [])
        .filter((c) => c.symbol?.toUpperCase() === q.toUpperCase());
      const coin = coins[0];
      if (coin?.id) {
        if (coin.id === "solana") {
          address = WSOL; resolvedFromTicker = "SOL"; resolved = true;
        } else {
          const detail = await fetchCgWithRetry(
            `${CG_BASE}/coins/${encodeURIComponent(coin.id)}?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=false`,
            { headers: CG_HEADERS }
          );
          const mint = ((detail.json as { platforms?: Record<string, string> } | null)?.platforms || {}).solana;
          if (mint && isSolanaAddress(mint)) {
            address = mint; resolvedFromTicker = coin.symbol?.toUpperCase() || q.toUpperCase(); resolved = true;
          }
        }
      }
    } catch { /* fall through to DexScreener */ }
    if (!resolved) {
      const s = await fetchJson(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(q)}`);
      const allPairs = ((s.json as { pairs?: Array<DexPair & { chainId?: string }> } | null)?.pairs || []);
      const sol = allPairs.filter(
        (p) => p.chainId === "solana" && p.baseToken?.symbol?.toUpperCase() === q.toUpperCase()
      );
      const byAddr = new Map<string, { address: string; totalLiq: number; totalVol: number; symbol: string }>();
      for (const p of sol) {
        const addr = p.baseToken?.address;
        if (!addr) continue;
        const cur = byAddr.get(addr) || { address: addr, totalLiq: 0, totalVol: 0, symbol: p.baseToken?.symbol || "" };
        cur.totalLiq += p.liquidity?.usd || 0;
        cur.totalVol += p.volume?.h24 || 0;
        byAddr.set(addr, cur);
      }
      const ranked = [...byAddr.values()].sort((a, b) => (b.totalVol - a.totalVol) || (b.totalLiq - a.totalLiq));
      const top = ranked[0];
      if (!top?.address) {
        return NextResponse.json({ error: `No Solana token found for ticker "${q}". Try pasting the token address.` }, { status: 404 });
      }
      address = top.address;
      resolvedFromTicker = top.symbol || q.toUpperCase();
    }
  } else {
    return NextResponse.json({ error: "That does not look like a Solana address (base58, 32-44 chars) or a ticker." }, { status: 400 });
  }

  // 1. CoinGecko — token endpoint works on the public demo host without a key.
  //    Pools / top_holders / info need a key (401 without one) and are only
  //    called when COINGECKO_API_KEY is set.
  const cgJson = await fetchCgToken(address);
  const cgAttr = (cgJson as { data?: { attributes?: Record<string, unknown> } } | null)?.data?.attributes || null;

  // 2. DexScreener — free, no key: pools, liquidity, price change, buy/sell txns.
  const dex = await fetchJson(`https://api.dexscreener.com/tokens/v1/solana/${address}`);
  const dexPairs = (Array.isArray(dex.json) ? dex.json : []) as DexPair[];
  const byLiquidity = [...dexPairs].sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
  const topPair = byLiquidity[0] || null;
  // Some pairs miss a field (e.g. pairCreatedAt on some DEXes): fall back to
  // the most liquid pair that has the field, instead of scoring "unknown".
  const pairWithAge = byLiquidity.find((p) => p.pairCreatedAt) || null;
  const pairWithChange = byLiquidity.find((p) => p.priceChange?.h24 !== undefined && p.priceChange?.h24 !== null) || null;
  const pairWithTxns = byLiquidity.find((p) => p.txns?.h24 && (p.txns.h24.buys || p.txns.h24.sells)) || null;

  // 3. Solana RPC — mint account: mintAuthority / freezeAuthority / supply.
  const mint = await rpc("getAccountInfo", [address, { encoding: "jsonParsed" }]);
  const mintInfo = (mint.result as { value?: { data?: { parsed?: { info?: Record<string, unknown> } } } } | null)
    ?.value?.data?.parsed?.info || null;

  if (!cgAttr && !topPair && !mintInfo) {
    return NextResponse.json({ error: "Token not found on CoinGecko, DexScreener, or Solana. Check the address and try again." }, { status: 404 });
  }

  // 4. With Analyst key: CoinGecko pools + top holders.
  // Verified shapes (3 Dec 2026, Pro host):
  //   top_holders: {"data":{"id":"solana_<addr>","type":"top_holder",
  //     "attributes":{"holders":[{"rank":1,"percentage":"30.1596",...}]}}}
  //   The share field is the string "percentage" (0-100). A 404 means
  //   CoinGecko has no holder data for this token (beta coverage is
  //   incomplete — verified for BONK at its correct address): it is
  //   "no data", 0 points, never an error and never 0% concentration.
  let top10HolderShare: number | null = null;
  let holderStatus: "no-key" | "no-data" | "ok" | "error" = "no-key";
  let cgPools: unknown = null;
  let cgPoolCount = 0;
  if (CG_KEY) {
    const pools = await fetchJson(`${CG_BASE}/onchain/networks/solana/tokens/${address}/pools?page=1`, { headers: CG_HEADERS });
    const poolsParsed = parsePools(pools.json, pools.status);
    if (poolsParsed.status === "ok") { cgPools = pools.json; cgPoolCount = poolsParsed.count; }
    const holders = await fetchJson(`${CG_BASE}/onchain/networks/solana/tokens/${address}/top_holders`, { headers: CG_HEADERS });
    const holdersParsed = parseTopHolders(holders.json, holders.status);
    if (holdersParsed.status === "ok") {
      top10HolderShare = holdersParsed.top10Share;
      holderStatus = "ok";
    } else {
      holderStatus = holdersParsed.status; // "no-data" | "error"
    }
  }

  const priceUsd = topPair?.priceUsd ? Number(topPair.priceUsd)
    : cgAttr?.price_usd ? Number(cgAttr.price_usd) : null;
  const liquidityUsd = topPair?.liquidity?.usd ?? null;
  let priceChange24h = pairWithChange?.priceChange?.h24 ?? null;
  const buys = pairWithTxns?.txns?.h24?.buys ?? null;
  const sells = pairWithTxns?.txns?.h24?.sells ?? null;
  const sellRatio24h = buys !== null && sells !== null && buys + sells > 0
    ? sells / (buys + sells) : null;
  const poolAgeMs = pairWithAge?.pairCreatedAt ?? null;

  // DexScreener sometimes omits 24h change for a pair; fall back to
  // CoinGecko simple price (works without a key) when the token has a
  // CoinGecko coin id.
  if (priceChange24h === null && cgAttr?.coingecko_coin_id) {
    const sp = await fetchJson(
      `${CG_BASE}/simple/price?ids=${encodeURIComponent(String(cgAttr.coingecko_coin_id))}&vs_currencies=usd&include_24hr_change=true`,
      { headers: CG_HEADERS }
    );
    const ch = (sp.json as Record<string, { usd_24h_change?: number }> | null)?.[String(cgAttr.coingecko_coin_id)]?.usd_24h_change;
    if (typeof ch === "number") priceChange24h = ch;
  }

  const { score, verdict, factors } = scoreToken({
    liquidityUsd,
    hasPool: topPair !== null,
    mintAuthority: mintInfo ? (mintInfo.mintAuthority as string | null) : undefined,
    freezeAuthority: mintInfo ? (mintInfo.freezeAuthority as string | null) : undefined,
    priceChange24h,
    sellRatio24h,
    poolAgeMs,
    top10HolderShare,
    holderStatus,
  });

  const name = (cgAttr?.name as string) || topPair?.baseToken?.name || "Unknown token";
  const symbol = (cgAttr?.symbol as string) || topPair?.baseToken?.symbol || "";

  // Market cap / FDV: prefer DexScreener, then CoinGecko's own figure.
  // If both are missing (CoinGecko sometimes omits them), derive from
  // CoinGecko price x CoinGecko normalized supply — same source data,
  // labelled as a market-cap figure, not a new fact.
  const normSupply = cgAttr?.normalized_total_supply ? Number(cgAttr.normalized_total_supply) : null;
  const derivedMcap = priceUsd !== null && normSupply ? priceUsd * normSupply : null;
  const marketCapUsd = topPair?.marketCap
    ?? (cgAttr?.market_cap_usd ? Number(cgAttr.market_cap_usd) : null)
    ?? derivedMcap;
  const fdvUsd = topPair?.fdv
    ?? (cgAttr?.fdv_usd ? Number(cgAttr.fdv_usd) : null)
    ?? derivedMcap;

  return NextResponse.json({
    address,
    resolvedFromTicker,
    name,
    symbol,
    imageUrl: (cgAttr?.image_url as string) || null,
    priceUsd,
    marketCapUsd,
    fdvUsd,
    volume24hUsd: topPair?.volume?.h24 ?? (cgAttr?.volume_usd ? Number((cgAttr.volume_usd as { h24?: string }).h24) : null),
    totalSupply: cgAttr?.total_supply ? String(cgAttr.total_supply) : null,
    topPool: topPair ? {
      dex: topPair.dexId, pairAddress: topPair.pairAddress,
      liquidityUsd: topPair.liquidity?.usd ?? null, pairCreatedAt: topPair.pairCreatedAt ?? null,
    } : null,
    cgPoolsAvailable: cgPools !== null,
    cgPoolsCount: cgPoolCount,
    holderStatus,
    score,
    verdict,
    factors,
    keyMode: CG_KEY ? "analyst" : "demo",
    sources: [
      { name: "CoinGecko API", what: "token price, market cap, FDV, supply", url: "https://docs.coingecko.com/reference/onchain-tokens" },
      { name: "DexScreener API", what: "pools, liquidity, 24h price change, buy/sell trades", url: "https://docs.dexscreener.com/api/reference" },
      { name: "Solana RPC", what: "mint / freeze authority from the mint account", url: "https://api.mainnet-beta.solana.com" },
    ],
    fetchedAt: new Date().toISOString(),
  });
}
