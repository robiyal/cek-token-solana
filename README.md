# CekDulu — Cek Token Sebelum Beli

Check a Solana token **before** you buy it. Paste a token address or ticker,
get a plain-language verdict — **HIJAU / KUNING / MERAH** — with every factor
and every point shown. No black box.

Built for the **Long Tail hackathon** (CoinGecko API × Superteam, Solana),
**Consumer Apps track**, 1–15 Dec 2026. One project, one track.

Live demo: https://cek-token-solana.vercel.app
Demo video (2:22): https://youtube.com/shorts/UJiqVeMqK7w

**Try it in 10 seconds** — deep links run the check on load:
[SOL](https://cek-token-solana.vercel.app/?q=SOL) ·
[USDC](https://cek-token-solana.vercel.app/?q=USDC) ·
[BONK](https://cek-token-solana.vercel.app/?q=BONK) ·
[JUP](https://cek-token-solana.vercel.app/?q=JUP)
(scores are live and drift with market data — that is the point).

| SOL verdict (mobile) | Risky memecoin verdict (mobile) |
| --- | --- |
| ![SOL verdict, HIJAU](public/screenshots/verdict-sol-360.png) | ![Risky token verdict](public/screenshots/verdict-risky-360.png) |

More screenshots in [`public/screenshots/`](public/screenshots/); live test
records in `TESTS.md`.

## What it does

1. You paste a Solana token address (or a ticker like `BONK`).
2. The server fetches live data and scores the token on 6 factors:
   - **Liquidity (top pool)** — thin liquidity = one sell can crash the price
   - **Mint / freeze authority** — read from the mint account on Solana
   - **Price change, 24h**
   - **Sell pressure, 24h** — share of sells among all trades
   - **Pool age** — brand-new pools are the most common rug territory
   - **Top-10 holder share** — only when CoinGecko holder data is available
3. Verdict: **HIJAU** (green, score 0–24), **KUNING** (yellow, 25–49),
   **MERAH** (red, 50+). Each factor shows its live number and the points
   it adds:

   | Factor | Max points | Source |
   | --- | ---: | --- |
   | Liquidity (top pool) | 25 | DexScreener |
   | Price change, 24h | 20 | DexScreener (CoinGecko fallback) |
   | Sell pressure, 24h | 15 | DexScreener |
   | Pool age | 15 | DexScreener |
   | Top-10 holder share (LP holdings excluded) | 15 | **CoinGecko `top_holders`** |
   | Mint / freeze authority | 12 | Solana RPC (mint account) |

   Token identity, price, market cap, FDV, and supply come from the
   **CoinGecko onchain token endpoint** on every check.
4. Optional: connect a Phantom / Solflare wallet to see whether you already
   hold the token and what it is worth. The verdict works without a wallet.
   PnL is deliberately **not** shown — your buy price is unknown to the app,
   and inventing one would be fabrication.

## Architecture

```
Browser (Next.js page, wallet adapter)
   │  GET /api/check?q=<address|ticker>          GET /api/holdings?wallet&mint
   ▼                                              ▼
Next.js API routes (server-side only — API key never reaches the browser)
   ├─ CoinGecko API ── onchain token (identity/price/mcap/FDV/supply),
   │                   pools, top_holders (Analyst key), ticker search
   ├─ DexScreener ──── pools, liquidity, 24h change, buy/sell counts, pool age
   └─ Solana RPC ───── getAccountInfo (mint/freeze authority),
                       getTokenAccountsByOwner (your holdings)
   ▼
lib/score.ts — 6 factors → points → HIJAU / KUNING / MERAH, every point shown
```

One upstream failing never 500s a check: that source degrades to
"no data / not scored" and the verdict says so. No number is invented.

## How CoinGecko API is used

CoinGecko API is a core part of the product — the token identity and price
come from it:

- `GET /onchain/networks/solana/tokens/{address}` — token name, symbol,
  image, price in USD, market cap, FDV, total supply. This endpoint works on
  the public demo host (`api.coingecko.com`) without a key, so the app works
  end-to-end in demo mode.
- With `COINGECKO_API_KEY` set (the free Analyst key from the hackathon),
  the proxy switches to `pro-api.coingecko.com` with the
  `x-cg-pro-api-key` header and additionally calls:
  - `GET /onchain/networks/solana/tokens/{address}/pools` — CoinGecko pools
  - `GET /onchain/networks/solana/tokens/{address}/top_holders` — feeds the
    top-10 holder concentration factor
- The key is held **server-side only**, in the `/api/check` route. It never
  reaches the browser, is never committed, and never appears in the README.
- Without the key, the holder factor is shown as **"not checked in V1"** and
  scores 0 points — no number is invented.
- CoinGecko data is attributed wherever it is shown (footer + Sources section).

The other two data sources are supporting, not replacements:
- **DexScreener API** (free, no key): pools, liquidity, 24h price change,
  buy/sell trade counts, pool creation time.
- **Solana RPC** (free public endpoints): the mint account, for mint/freeze
  authority. Falls back across public RPCs when one rate-limits (429).

## How Solana is used

- Every check is for a token on the **Solana** network (CoinGecko onchain
  network id `solana`).
- Mint / freeze authority is read from the onchain mint account via Solana
  RPC (`getAccountInfo`, parsed mint data).
- Users can connect a Solana wallet (Phantom / Solflare, via
  `@solana/wallet-adapter`) to check their holdings of the token
  (`getTokenAccountsByOwner`, server-side in `/api/holdings`).
- No transaction is ever sent, no signature is ever requested, no funds move.

## Setup

```bash
npm install
cp .env.example .env.local   # leave COINGECKO_API_KEY empty for demo mode
npm run dev                  # http://localhost:3000
npm run build && npm start   # production
```

Node 22, Next.js 15 (App Router).

## Environment variables

| Variable | Required | What it does |
| --- | --- | --- |
| `COINGECKO_API_KEY` | No | Free Analyst key from the hackathon. Empty = public demo endpoints. When set, the proxy uses `pro-api.coingecko.com` and enables pools + top-holder data. **Never commit a real key.** |
| `SOLANA_RPC_URL` | No | Defaults to `https://api.mainnet-beta.solana.com`. The server also falls back to `https://solana-rpc.publicnode.com` when the first RPC rate-limits. |

`.env.example` contains placeholders only.

## Screenshots

- `public/screenshots/verdict-sol-360.png` — SOL verdict, mobile (~360px)
- `public/screenshots/verdict-sol-desktop.png` — SOL verdict, desktop
- `public/screenshots/verdict-risky-360.png` — risky memecoin verdict, mobile
- `public/screenshots/verdict-risky-desktop.png` — risky memecoin verdict, desktop

## Tests

See [`TESTS.md`](TESTS.md) — 10 real Solana tokens checked live
(5 established, 4 fresh pump tokens, WIF), plus ticker resolution and invalid
input. Each row records the verdict, score, and per-factor points.

## Deploy

Vercel (free tier) — the `/api` routes need a server runtime, so static
export is not used:

1. Push this repo to GitHub (already public: `robiyal/cek-token-solana`).
2. In Vercel: **Add New → Project → Import** the repo.
3. Framework preset: **Next.js**. No build-command changes needed.
4. Environment variables: set `COINGECKO_API_KEY` to the free Analyst key
   from the hackathon and optionally `SOLANA_RPC_URL`.
   Leave the key out for demo-mode deploy.
5. Deploy. The live URL is at the top of this README and in the
   Superteam Earn submission.

## Known limits (V1, honest list)

- Holder concentration is not scored without the Analyst key (CoinGecko
  `top_holders` returns 401 without one — verified live 3 Dec 2026).
  The same applies to CoinGecko `pools` and `info` endpoints. The
  parsing is fixed to the Pro shape verified live (`holders[].percentage`,
  0–100 string; a 404 means no holder data for that token) and proven by
  `scripts/test-holder-parse.mjs` — verified live with the key set
  (SOL/JUP/USDC/BONK/EPEP checked 3–4 Dec 2026, see TESTS.md).
- Public Solana RPCs rate-limit `getAccountInfo` under burst load; the
  server retries across fallback RPCs, but the authority factor can still
  show "could not check" (+5 neutral points) at peak times.
- Ticker lookup resolves via CoinGecko search + coin detail
  (`platforms.solana`), with a DexScreener volume-ranked fallback.
  Copycat tokens sharing a ticker can still confuse the fallback —
  pasting the address is always exact. In burst runs the CoinGecko demo
  tier can 429, which drops tickers to the fallback (reproduced: WIF to
  a 23h-old fake, USDC to a bridged mint); the Analyst key is the fix.
- Extreme 24h pumps are flagged: +300% or more scores 10 points (warn)
  on the price factor.
- A single upstream timeout no longer 500s a check — that source degrades
  to "no data" instead (verified: a pre-fix run had 12 of 15 checks 500
  on `TimeoutError` from this VM's egress proxy).
- CoinGecko's onchain `market_cap_usd` for wrapped SOL reflects the
  onchain token supply, not SOL's full market cap.
- DexScreener sometimes returns a top pair without `pairCreatedAt` or
  24h change; the server falls back to the next most liquid pair that has
  the field.
