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

## Holder fix — re-test (3 Dec 2026, final build, demo mode)

What changed: the `top_holders` / `pools` parsing was rewritten to the
shape verified live against the Pro host with the Analyst key
(`data.attributes.holders[].percentage`, a 0–100 string — the V1 guesses
`percentage_of_total_supply` / `holding_percentage` / `share` were wrong).
A 404 is now "no holder data for this token", 0 points, never an error and
never 0% concentration. Parsing lives in `lib/coingecko-parse.ts` and is
covered by `scripts/test-holder-parse.mjs` (mock payloads in the verified
shape: SOL top holder 30.1596%, JUP 24.776%, BONK 404 — all pass).

Also in this build: extreme pumps now score on the price factor (+300% in
24h or more = 10 points, warn), and a single upstream timeout no longer
500s the whole check — `fetchJson` degrades to "no data" for that source
(the first re-test run had 12 of 15 checks 500 on `TimeoutError` while
direct curls to the same hosts answered in under 1s; after the fix the
full suite returns JSON every time).

Full-suite re-test, 3 Dec 2026 ~19:05 WIB, demo mode (no key — holder
factor unscored, `holderStatus: no-key`). Scores are live-market snapshots.

| Token | Expected | Verdict | Score | Breakdown (points) |
| --- | --- | --- | --- | --- |
| SOL `So11…1112` | HIJAU | HIJAU | 5 | liq 0, auth 0, ch24 5 (-13.5%), sells 0, age 0 |
| USDC `EPjF…1v` | HIJAU | HIJAU | 17 | liq 0, auth 12, ch24 0, sells 0, age 5 |
| USDT `Es9v…NYB` | HIJAU | HIJAU | 22 | liq 5, auth 12, ch24 0, sells 0, age 5 |
| JUP `JUPy…DvCN` | HIJAU | HIJAU | 10 | liq 5, auth 0, ch24 5 (-13.6%), sells 0, age 0 |
| BONK `DezX…263` | HIJAU | HIJAU | 5 | liq 5, auth 0, ch24 0, sells 0, age 0 |
| LAMPORT `EyiA…pump` | KUNING/MERAH | KUNING | 40 | liq 25, auth 0, ch24 0, sells 0, age 15 |
| EPEP `GXrW…pump` | KUNING/MERAH | MERAH | 50 | liq 25, auth 0, ch24 10 (+691.0% — pump flag, new), sells 0, age 15 |
| NECTAR `Hi9p…pump` | MERAH | MERAH | 55 | liq 20, auth 0, ch24 20 (-72.0%), sells 0, age 15 |
| Quantcum `9FLE…p8fSN` | KUNING | MERAH | 55 | liq 20 ($5,575), auth 0, ch24 20 (-63.2%), sells 0, age 15 |
| ticker `BONK` | = BONK | HIJAU | 5 | Resolved to `DezX…263` |
| ticker `SOL` | = SOL | HIJAU | 5 | Resolved to wrapped SOL |
| ticker `JUP` | = JUP | HIJAU | 10 | Resolved to `JUPy…DvCN` |
| ticker `WIF` (lone re-check) | HIJAU | HIJAU | 12 | Resolved to `EKpQ…cjm`, liq 12, ch24 0 (-8.2%), age 0 |
| ticker `USDC` (lone re-check) | HIJAU | HIJAU | 17 | Resolved to `EPjF…1v` |
| `notanaddress!!!` | error | error | — | Clean 400 message |

Notes:
- **No verdict-direction regression** for the 9 address queries: the
  five established tokens are still HIJAU, NECTAR still MERAH. EPEP moved
  KUNING 40 → MERAH 50 only because of the new pump flag (+691% now
  scores 10 instead of 0) — inside its KUNING/MERAH expectation.
- **Quantcum moved KUNING 27 (V1) → MERAH 55 on live data, not on code:**
  it kept crashing between runs (liquidity $13.8k → $5.6k, 24h change
  +75.8% → -63.2%). A 1-hour-old pump token in free fall reads MERAH
  honestly.
- **Ticker resolution under demo-tier rate limits (reproduced twice):**
  in burst runs the CoinGecko search/detail calls 429, the DexScreener
  fallback takes over, and it picked a wrong token twice — ticker WIF to
  a 23h-old copycat (scored MERAH 60, NOT the real WIF) and ticker USDC
  to a bridged variant `5vJm…` (HIJAU 0). Lone re-checks minutes later
  resolved both correctly (WIF → `EKpQ…cjm` HIJAU 12, USDC → `EPjF…1v`
  HIJAU 17). A retry-on-429 was added to the ticker path and a strict
  verify-then-reject guard was tried and REVERTED: it turned every
  rate-limited ticker into a 503 instead of resolving it. The remaining
  mitigation is the Analyst key (Pro host, 500 RPM) at deploy; until
  then, pasting the address is always exact. The burst-run copycat rows
  are NOT recorded as WIF/USDC results above — the lone re-checks are.
- **Holder factor still unverified live:** the parsing is proven against
  mocked payloads in the verified shape, but no live Analyst-key call
  has run through this route yet. When the key is set, the first live
  check must confirm `top10Share` for SOL/JUP in the UI before
  submitting. A 404 for a token (BONK) must show "no holder data for
  this token", not an error.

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
  says so instead of inventing a number. The parsing is now fixed to the
  shape verified live on the Pro host (`data.attributes.holders[].
  percentage`, 0–100 string; BONK 404s — beta coverage is incomplete),
  proven by `scripts/test-holder-parse.mjs`, but no live Analyst-key call
  has run through this route yet — confirm it on the first keyed check.
- WIF's top DexScreener pair shows only ~$93k liquidity; liquidity is
  fragmented across many pairs and the endpoint returns a subset.
  Verdict direction is unaffected (HIJAU either way).
- Extreme 24h pumps are now flagged: +300% or more in 24h scores 10
  points (warn) on the price factor. EPEP (+691%) is the only token in
  the table that trips it.
- Ticker lookup degrades under CoinGecko demo-tier rate limits: in burst
  runs the search/detail calls 429 and the DexScreener fallback can pick
  a copycat or bridged variant (reproduced: WIF to a 23h-old fake, USDC
  to a bridged mint). Lone calls resolve correctly. The Analyst key
  (Pro host, 500 RPM) is the fix; pasting the address is always exact.
- A check takes ~8–30s end-to-end from this VM (slow egress + upstream
  rate limits); on Vercel it should be faster. CoinGecko token calls are
  cached server-side for 60s. A single upstream timeout no longer 500s
  the check — that source degrades to "no data" instead.

## Live keyed verification — Vercel production (3 Dec 2026 ~20:29 WIB)

Deployed from `f734f52` with `COINGECKO_API_KEY` set (Production + Preview).
First live keyed checks exposed a calibration bug the mock tests could not:
with holder data live, SOL/JUP/USDC all read KUNING — the holder factor
counted LP-labelled pooled liquidity as single-wallet concentration
(wSOL top holder 30.28% is labelled LP) and the 35% band edge put USDC's
35.48% (custody/exchange wallets) at 10 pts.

Fix (commit after `f734f52`): `parseTopHolders` excludes LP-labelled
holders before taking the top 10, and the holder bands moved 0.35 → 0.40
(calibrated on the measured live shares: SOL ex-LP 28.6%, USDC 35.5%,
JUP 62.6%). **Verified live on the `27f091a` redeploy (~20:40 WIB): SOL
15 HIJAU (holders 5 pts, 29%), USDC 22 HIJAU, BONK 15 HIJAU, JUP 25
KUNING (honest — two wallets hold ~49%, top-10 65%).** (One stale read
right after the push still showed SOL 25 — old deployment serving.)

Pre-fix live keyed table (3 Dec ~20:29 WIB, `cek-token-solana.vercel.app`):

| Token | Verdict | Score | Holder pts | Note |
|---|---|---|---|---|
| SOL | KUNING | 25 | 15 (61% incl. LP) | price 5 (-11.8%), sells 5 |
| JUP | KUNING | 25 | 15 (62.6%) | liq 5, price 5 |
| BONK | HIJAU | 15 | 10 | holder data live (was 404 in connector checks) |
| USDC | KUNING | 27 | 10 (35.5%) | auth 12 + age 5 + holders 10 |
| NECTAR (ticker) | KUNING | 40 | 5 (28%) | ticker now resolves to a NEW NECTAR (`GwJG…`, 3h old, $15 liq) — not the `Hi9p…pump` token in the V1 table. Ticker drift: use an address for the MERAH demo, or EPEP. |

## Screenshots

`public/screenshots/` — SOL verdict at 360px + desktop, risky NECTAR
verdict at 360px + desktop. Checked visually: verdict, score bar, all six
factors, wallet section, and sources are readable at 360px. No console
errors from the app itself (only Chromium's proxy failing to fetch the
external token image in this VM — the image hides itself on error).

## Demo video (final, 3 Dec ~22:16 WIB)

`~/workspace/goals/long-tail-hackathon-entry-coingecko-x-superteam/files/demo-video-final.mp4`
— 2:19 (139s), 1080x2340, h264 + silent AAC, 4.7 MB. Built from iyal's phone
recording (trimmed first 14s dead air) + an EPEP clip rendered locally.

- Phone part: SOL HIJAU 5, USDC HIJAU 22, BONK HIJAU 15, JUP HIJAU 20
  (scores drifted live during recording, all HIJAU).
- EPEP clip (18s): app rendered locally from the production build
  (`next start`, Playwright Chromium 1148) with the live `/api/check?q=EPEP`
  JSON fetched 22:08 WIB — MERAH 55, +1941%/24h, pool 5h, liquidity 0.
  Static shell translated to Indonesian in-page to match Chrome's
  auto-translate on iyal's phone (app itself is English-only; verdict
  content stays English, exactly like the phone footage). 3-line caption
  burned in for 2.5–6.5s.
- Audio: silent throughout (phone recorder was set to no sound). No
  narration — the on-screen verdicts + the EPEP caption carry it.
- Join verified visually: JUP HIJAU 20 at 2:00 → EPEP MERAH 55 at 2:05.

## Demo video with narration (3 Dec ~22:40 WIB)

`demo-video-narasi.mp4` in the goal files dir — same 2:19 video, now with
Indonesian AI narration (Helio/default voice, `/opt/hatch/bin/tts`,
`--language id`), 12 segments placed on the actual footage map
(SOL 0–38s, USDC 38–86s, BONK 86–106s, JUP 106–121s, EPEP 121–139s).
Verified with silencedetect (-40dB): longest gap 5.4s, no overlaps.
Narration script + timings: `narasi-demo.md` in the goal files dir.
This is the version to upload to YouTube.

## Narration v1 — DEFECTIVE, superseded (3 Dec ~22:42 WIB)

`demo-video-narasi.mp4` has two defects iyal found on listen:
1. Ticker pronunciation inconsistent (SOL/BONK/JUP read sometimes as a word,
   sometimes spelled) — fix: spell tickers as letters in TTS text
   ("es o el", "be o en ka", "je u pe").
2. Narration always lags the video — segments started at/after the verdict
   appeared. Fix: start each segment at the tap/check moment so the voice
   leads the visual.
Iyal re-recorded the video (140 MB, cannot be sent in chat — needs a Drive /
YouTube link). New recording is still silent. v2 narration to be rendered
after the new file arrives, timed on its actual tap moments.

Correction from iyal (3 Dec ~22:47 WIB) — ticker pronunciation for TTS,
overrides the letter-spelling plan above: SOL = "sol" (word, not "es o el"),
BONK = "bong" (not "b o n k"), JUP = "je yu pi" (not "je u pe"). Use exactly
these spellings in the v2 narration text so every mention sounds the same.

## Demo video v2 FINAL (4 Des ~04:30 WIB)

`demo-video-v2-narasi.mp4` in the goal files dir — 2:22 (141.8s), 1080x2340,
17 MB. Source: iyal's re-recorded video (YouTube Shorts IgHz-0U6sOw,
downloaded via yt-dlp, 136.9s, 12s dead air trimmed) + EPEP clip re-rendered
from live data 4 Des 04:17 WIB (MERAH 55, +1941%, pool 11h).
Fixes vs v1 narration: tickers pronounced per iyal — SOL "sol", BONK "bong",
JUP "je yu pi", USDC spelled "u es de ce"; every segment starts AT or just
BEFORE its tap moment (intro+SOL merged from 0:00); USDC score updated
22 → 17 (live drift). Verified: silencedetect longest gap 6.3s (SOL factor
scroll) / 5.6s (JUP→EPEP transition); join frames checked — no English flash
at the EPEP cut, caption appears together with the MERAH card (clip 1.5–5.5s).
Narration script: `narasi-demo-v2.md` in the goal files dir.
This is the version to upload to YouTube for the Superteam submission.
