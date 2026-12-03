// Pure parsers for CoinGecko onchain responses. Shapes verified live
// 3 Dec 2026 against the Pro host with the Analyst key.
//
// top_holders:
//   {"data":{"id":"solana_<addr>","type":"top_holder","attributes":
//     {"last_updated_at":"...","holders":[
//       {"rank":1,"address":"...","label":"LP"|null,"amount":"...",
//        "percentage":"30.1596","value":"..."}]}}}
// The share field is the STRING "percentage" in 0-100 units. Earlier
// guesses (percentage_of_total_supply / holding_percentage / share) were
// wrong and are not tried here.
// A 404 means CoinGecko has no holder data for this token (beta coverage
// is incomplete — verified for BONK at its correct address). 404 is NOT
// an error and NOT 0% concentration: it is "no data", scored 0 points.

export type HolderResult =
  | { status: "ok"; top10Share: number; topHolderPct: number; holderCount: number }
  | { status: "no-data" }
  | { status: "error" };

export function parseTopHolders(json: unknown, httpStatus: number): HolderResult {
  if (httpStatus === 404) return { status: "no-data" };
  if (httpStatus < 200 || httpStatus >= 300) return { status: "error" };
  const attrs = (json as { data?: { attributes?: { holders?: unknown } } } | null)
    ?.data?.attributes;
  const holders = Array.isArray(attrs?.holders) ? attrs.holders : [];
  if (holders.length === 0) return { status: "no-data" };
  // LP-labelled holders are pooled liquidity owned by many wallets, not a
  // single wallet that can dump: exclude them before taking the top 10.
  // Measured 3 Dec 2026 (live, Analyst key): wSOL's top holder is 30.28%
  // labelled LP, and counting it pushed SOL to a 15/15 holder penalty.
  // Excluding LP labels, SOL's top-10 non-LP share is ~28.6%.
  const nonLp = holders.filter((h) => {
    const label = (h as { label?: unknown } | null)?.label;
    return typeof label !== "string" || label.trim().toLowerCase() !== "lp";
  });
  if (nonLp.length === 0) return { status: "no-data" };
  const pcts = nonLp.slice(0, 10).map((h) => {
    const p = (h as { percentage?: unknown } | null)?.percentage;
    const n = typeof p === "number" ? p : typeof p === "string" ? Number(p) : NaN;
    return Number.isFinite(n) ? n : NaN;
  }).filter((n) => !Number.isNaN(n));
  if (pcts.length === 0) return { status: "no-data" };
  const sum = pcts.reduce((a, b) => a + b, 0);
  // Percentages arrive as 0-100 strings; normalise to a 0-1 share.
  const norm = (v: number) => (v > 1 ? v / 100 : v);
  return {
    status: "ok",
    top10Share: norm(sum),
    topHolderPct: norm(pcts[0]),
    holderCount: nonLp.length,
  };
}

// pools:
//   {"data":[{"id":"solana_<pool>","type":"pool","attributes":{
//     "address":"...","name":"...","pool_created_at":"...",
//     "fdv_usd":"...","market_cap_usd":"...",
//     "price_change_percentage":{"h24":"..."},
//     "base_token_price_usd":"..."}}]}
// Same 404 tolerance as holders: a token with no CoinGecko pools is
// "no data", not an error.

export type PoolsResult =
  | { status: "ok"; count: number; firstCreatedAt: string | null }
  | { status: "no-data" }
  | { status: "error" };

export function parsePools(json: unknown, httpStatus: number): PoolsResult {
  if (httpStatus === 404) return { status: "no-data" };
  if (httpStatus < 200 || httpStatus >= 300) return { status: "error" };
  const data = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(data) || data.length === 0) return { status: "no-data" };
  const first = (data[0] as { attributes?: { pool_created_at?: unknown } } | null)
    ?.attributes?.pool_created_at;
  return {
    status: "ok",
    count: data.length,
    firstCreatedAt: typeof first === "string" ? first : null,
  };
}
