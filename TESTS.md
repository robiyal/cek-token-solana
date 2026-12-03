# TESTS — CekDulu V1

Live checks against the production build (`npm run build` + `next start`),
3 Dec 2026. Scores are snapshots of live market data — they move with the
market. What matters is the verdict direction, not the exact point total.

## Verdict scale

HIJAU 0–24 · KUNING 25–49 · MERAH 50+. Six factors, max 92 points
(liquidity 25, authority 12, price 24h 20, sell pressure 15, pool age 15,
holders 15 — holders unscored without the Analyst key).

## 10 real tokens + ticker + invalid input

Run 3 Dec 2026 ~18:25 WIB (consolidated), authority re-test ~18:50 WIB
after the weight calibration below.

| # | Token | Expected | Verdict | Score | Breakdown (points) |
| --- | --- | --- | --- | --- | --- |
| 1 | SOL `So11…1112` | HIJAU | HIJAU | 10 | liq 0, auth 0 (both revoked), ch24 5 (-10.9%), sells 5 (55%), age 0 (1252d) |
| 2 | USDC `EPjF…1v` | HIJAU | HIJAU | 17 | liq 0, auth 12 (mint+freeze LIVE), ch24 0, sells 0, age 5 (no pool date) |
| 3 | USDT `Es9v…NYB` | HIJAU | HIJAU | 22 | liq 5 ($135k top pair), auth 12 (mint+freeze LIVE), ch24 0, sells 0, age 5 (no pool date) |
| 4 | JUP `JUPy…DvCN` | HIJAU | HIJAU | 10 | liq 5, auth 0, ch24 5 (-11.1%), sells 0, age 0 (1037d) |
| 5 | BONK `DezX…263` | HIJAU | HIJAU | 5 | liq 5, auth 0, ch24 0, sells 0, age 0 (1439d) |
| 6 | LAMPORT `EyiA…pump` | KUNING/MERAH | KUNING | 40 | liq 25 (pool exists, no liquidity reported), auth 0, ch24 0, sells 0, age 15 (2h old) |
| 7 | EPEP `GXrW…pump` | KUNING/MERAH | KUNING | 40 | liq 25 (no liquidity reported), auth 0, ch24 0 (+691% — not penalised, see notes), sells 0, age 15 (2h old) |
| 8 | NECTAR `Hi9p…pump` | MERAH | MERAH | 55 | liq 20 ($4.2k), auth 0, ch24 20 (-76.7%), sells 0, age 15 (2h old) |
| 9 | Quantcum `9FLE…p8fSN` | KUNING | KUNING | 27 | liq 12 ($13.8k), auth 0, ch24 0 (+75.8%), sells 0, age 15 (1h old) |
| 10 | WIF `EKpQ…cjm` | HIJAU | HIJAU | 17 | liq 12 ($93k top pair — see notes), auth 0, ch24 0, sells 5 (55%), age 0 (929d) |
| 11 | ticker `BONK` | = #5 | HIJAU | 5 | Resolved to the real BONK mint `DezX…263` (see bug note) |
| 12 | `notanaddress!!!` | error | error | — | Clean message: not a Solana address or ticker |

Ticker resolution also verified separately: `SOL` → wrapped SOL
`So11…1112`, `JUP` → `JUPy…DvCN`, `USDC` → `EPjF…1v` — all correct.

## Calibration note — authority weight (3 Dec 2026)

First run gave USDC 22 and USDT **27 (KUNING)** with mint 12 + freeze 5
(17 points): regulated stablecoins keep both authorities live by design,
so authority alone pushed them over the KUNING line. The weight was cut
to mint 8 + freeze 4 (max 12). USDC 22→17, USDT 27→22, both HIJAU.
A rug token with live authorities still lands in MERAH on the other
factors (thin liquidity + crash + 1h-old pool = 55+ even with auth 0).
No token was special-cased by address.

## Bugs found by testing (all fixed in V1)

1. **Ticker resolved to a fake BONK.** DexScreener search top-by-liquidity
   returned a copycat at 3.3x the real price. Fix: CoinGecko search +
   coin detail (`platforms.solana`) first, DexScreener volume-ranked
   fallback second. Verified: `BONK`, `SOL`, `JUP`, `USDC` all resolve
   to the canonical mints now.
2. **"Could not check" mint authority on every token.** Public Solana RPC
   (`api.mainnet-beta.solana.com`) rate-limits `getAccountInfo` (429)
   under burst load. Fix: fallback RPC list
   (configured → `solana-rpc.publicnode.com` → mainnet-beta) with retries.
   Verified: SOL/USDC/USDT authorities now read correctly.
3. **USDC/USDT pool age "no data".** Their DexScreener pairs carry no
   `pairCreatedAt`. Fix: fall back to the next most liquid pair that has
   the field; still unknown for USDC/USDT (+5 neutral, documented).
4. **24h change missing for some pairs.** Fix: fall back to CoinGecko
   simple price `usd_24h_change` when the token has a CoinGecko coin id.
   Verified on USDC (+0.0%).
5. **Micro prices showed `$0.0000`.** Fixed formatting (exponential below
   $0.0001) — NECTAR now shows `$7.20e-6`.

## Endpoint verification (live, 3 Dec 2026)

| Endpoint | No key | Notes |
| --- | --- | --- |
| CoinGecko `onchain/networks/solana/tokens/{addr}` | works | price, mcap, FDV, supply |
| CoinGecko `onchain/.../tokens/{addr}/pools` | **401** | needs Analyst key |
| CoinGecko `onchain/.../tokens/{addr}/top_holders` | **401** | needs Analyst key |
| CoinGecko `onchain/.../tokens/{addr}/info` | **401** | needs Analyst key |
| CoinGecko `/search`, `/coins/{id}`, `/simple/price` | works | ticker resolution + 24h fallback |
| DexScreener `tokens/v1/solana/{addr}`, search | works | pools, liquidity, trades, pool age |
| Solana RPC `getAccountInfo` (mint) | works | mint/freeze authority; fallback RPCs needed |
| Solana RPC `getTokenLargestAccounts` | **429** | rate-limited on all free public RPCs — holders via CoinGecko key instead |

## Known limits (carried into V1 honestly)

- Holder concentration is **not scored** without the Analyst key — the UI
  says so instead of inventing a number.
- WIF's top DexScreener pair shows only ~$93k liquidity; liquidity is
  fragmented across many pairs and the endpoint returns a subset.
  Verdict direction is unaffected (HIJAU either way).
- Extreme 24h **pumps** (+691% for EPEP) score 0 — only drops are
  penalised. Next upgrade: flag pumps above +200% as a warning.
- A check takes ~8–30s end-to-end from this VM (slow egress + upstream
  rate limits); on Vercel it should be faster. CoinGecko token calls are
  cached server-side for 60s.

## Screenshots

`public/screenshots/` — SOL verdict at 360px + desktop, risky NECTAR
verdict at 360px + desktop. Checked visually: verdict, score bar, all six
factors, wallet section, and sources are readable at 360px. No console
errors from the app itself (only Chromium's proxy failing to fetch the
external token image in this VM — the image hides itself on error).
