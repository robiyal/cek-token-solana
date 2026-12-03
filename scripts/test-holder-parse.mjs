// Mock test for lib/coingecko-parse.ts + the score branches it feeds.
// Uses the payload shapes verified live 3 Dec 2026 against the Pro host
// with the Analyst key. No key, no network: run with `node
// scripts/test-holder-parse.mjs` (Node 24 strips types from the .ts imports).
import assert from "node:assert/strict";
import { parsePools, parseTopHolders } from "../lib/coingecko-parse.ts";
import { scoreToken } from "../lib/score.ts";

function holdersPayload(pcts, labels = null) {
  return {
    data: {
      id: "solana_test",
      type: "top_holder",
      attributes: {
        last_updated_at: "2026-12-03T10:00:00Z",
        holders: pcts.map((p, i) => ({
          rank: i + 1,
          address: `Holder${i + 1}`,
          label: labels ? labels[i] ?? null : null,
          amount: "1000000",
          percentage: String(p),
          value: "1000",
        })),
      },
    },
  };
}

// 1. SOL shape: top holder 30.1596% labelled LP (verified live) — LP
// holders are pooled liquidity, so they are excluded from the share:
// remaining 9 sum to 34.75%, largest non-LP holder 12.4%.
const sol = parseTopHolders(
  holdersPayload(["30.1596", "12.4", "8.1", "5.05", "3.2", "2.1", "1.5", "1.0", "0.8", "0.6"],
    ["LP", null, null, null, null, null, null, null, null, null]),
  200
);
assert.equal(sol.status, "ok");
assert.ok(Math.abs(sol.topHolderPct - 0.124) < 1e-9, `top holder ${sol.topHolderPct}`);
assert.ok(Math.abs(sol.top10Share - 0.3475) < 1e-9, `top10 share ${sol.top10Share}`);
assert.equal(sol.holderCount, 9);

// 1b. SOL live top-10 exactly as returned 3 Dec 2026 (ranks 1 + 10 are LP):
// non-LP sum is 28.5867% -> 5 pts on the holder factor.
const solLive = parseTopHolders(
  holdersPayload(["30.2774", "8.5463", "4.0574", "3.6144", "3.3198", "3.2946", "2.0331", "1.9795", "1.7416", "1.6786"],
    ["LP", null, null, null, null, null, null, null, null, "LP"]),
  200
);
assert.ok(Math.abs(solLive.top10Share - 0.285867) < 1e-6, `live SOL top10 ${solLive.top10Share}`);
// (Its 5-pt score branch is asserted in section 7 below, once `base` exists.)

// 2. JUP shape: top holder 24.776% (verified live).
const jup = parseTopHolders(holdersPayload(["24.776", "9.5", "4.2"]), 200);
assert.equal(jup.status, "ok");
assert.ok(Math.abs(jup.topHolderPct - 0.24776) < 1e-9);

// 3. BONK 404: correct address, no holder data — "no-data", not an error.
const bonk = parseTopHolders(
  { status: { error_code: 404, error_message: "Not found" } },
  404
);
assert.equal(bonk.status, "no-data");

// 4. 401 / 500 are errors, not "no data".
assert.equal(parseTopHolders({}, 401).status, "error");
assert.equal(parseTopHolders({}, 500).status, "error");

// 5. Empty holders list is "no-data".
assert.equal(parseTopHolders({ data: { attributes: { holders: [] } } }, 200).status, "no-data");

// 6. Pools: SOL returns data[] with pool objects.
const pools = parsePools(
  { data: [
    { id: "solana_p1", type: "pool", attributes: { address: "p1", name: "SOL / USDC", pool_created_at: "2023-01-01T00:00:00Z", fdv_usd: "100", market_cap_usd: "100", price_change_percentage: { h24: "1.5" }, base_token_price_usd: "200" } },
    { id: "solana_p2", type: "pool", attributes: { address: "p2", name: "SOL / USDT", pool_created_at: "2023-02-01T00:00:00Z" } },
  ] },
  200
);
assert.equal(pools.status, "ok");
assert.equal(pools.count, 2);
assert.equal(pools.firstCreatedAt, "2023-01-01T00:00:00Z");
assert.equal(parsePools({ status: { error_code: 404 } }, 404).status, "no-data");

// 7. Score branches fed by the parsers.
const base = {
  liquidityUsd: 5_000_000, hasPool: true,
  mintAuthority: null, freezeAuthority: null,
  priceChange24h: 0, sellRatio24h: 0.4, poolAgeMs: Date.now() - 400 * 86400_000,
  top10HolderShare: null,
};
// Holder 404 -> 0 pts, honest "no holder data" label.
const noData = scoreToken({ ...base, holderStatus: "no-data" });
assert.equal(noData.factors.find((f) => f.id === "holders").points, 0);
assert.equal(noData.factors.find((f) => f.id === "holders").value, "no holder data for this token");
// Holder ok at 66% -> 15 pts (bad).
const conc = scoreToken({ ...base, top10HolderShare: 0.649096, holderStatus: "ok" });
assert.equal(conc.factors.find((f) => f.id === "holders").points, 15);
// Holder ok at 30% -> 5 pts (new 20-40 band).
const mid = scoreToken({ ...base, top10HolderShare: 0.3, holderStatus: "ok" });
assert.equal(mid.factors.find((f) => f.id === "holders").points, 5);
// USDC live 35.48% -> 5 pts (was 10 under the old 35% edge).
assert.equal(scoreToken({ ...base, top10HolderShare: 0.3548, holderStatus: "ok" }).factors.find((f) => f.id === "holders").points, 5);
// Live SOL ex-LP 28.5867% -> 5 pts.
assert.equal(scoreToken({ ...base, top10HolderShare: solLive.top10Share, holderStatus: "ok" }).factors.find((f) => f.id === "holders").points, 5);
// JUP live 62.6% -> still 15 pts (two wallets hold ~49%).
assert.equal(scoreToken({ ...base, top10HolderShare: 0.626, holderStatus: "ok" }).factors.find((f) => f.id === "holders").points, 15);
// Extreme pump +691% (EPEP) -> 10 pts on the price factor.
const pump = scoreToken({ ...base, priceChange24h: 691 });
assert.equal(pump.factors.find((f) => f.id === "price24h").points, 10);
assert.equal(pump.factors.find((f) => f.id === "price24h").status, "warn");
// +75.8% (Quantcum) is untouched.
assert.equal(scoreToken({ ...base, priceChange24h: 75.8 }).factors.find((f) => f.id === "price24h").points, 0);
// A -11% drop is still 5 pts, as before.
assert.equal(scoreToken({ ...base, priceChange24h: -11 }).factors.find((f) => f.id === "price24h").points, 5);

console.log("holder-parse mock tests: all passed (SOL/JUP shapes, BONK 404, pools, score branches)");
