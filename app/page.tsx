"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { fmtUsd, fmtPct } from "@/lib/validate";

type Factor = { id: string; label: string; value: string; detail: string; points: number; maxPoints: number; status: string };
type Result = {
  address: string; resolvedFromTicker: string | null; name: string; symbol: string;
  imageUrl: string | null; priceUsd: number | null; marketCapUsd: number | null;
  fdvUsd: number | null; volume24hUsd: number | null; totalSupply: string | null;
  topPool: { dex: string; pairAddress: string; liquidityUsd: number | null; pairCreatedAt: number | null } | null;
  score: number; verdict: "HIJAU" | "KUNING" | "MERAH"; factors: Factor[];
  keyMode: string; sources: { name: string; what: string; url: string }[]; fetchedAt: string;
};

const EXAMPLES = [
  { label: "SOL", value: "So11111111111111111111111111111111111111112" },
  { label: "USDC", value: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
  { label: "BONK", value: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
  { label: "JUP", value: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
];

const WHY: Record<string, string> = {
  HIJAU: "Looks healthy on the checks above. Still do your own research — this is a checklist, not a guarantee.",
  KUNING: "Some warning signs. Only buy an amount you can afford to lose, and re-check before you buy.",
  MERAH: "Several red flags. Most people should skip this token.",
};

// The verdicts are Indonesian traffic-light words; gloss them for everyone else.
const GLOSS: Record<string, string> = { HIJAU: "green — proceed with care", KUNING: "yellow — caution", MERAH: "red — high risk" };

export default function Home() {
  return (
    <Suspense>
      <HomeInner />
    </Suspense>
  );
}

function HomeInner() {
  const searchParams = useSearchParams();
  const autoChecked = useRef(false);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [holding, setHolding] = useState<{ state: string; balance?: number; valueUsd?: number; error?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const { publicKey, connected } = useWallet();

  // Deep link: /?q=<address or ticker> runs the check on load, so a
  // verdict can be shared as a link.
  useEffect(() => {
    const initial = searchParams.get("q");
    if (initial && !autoChecked.current) {
      autoChecked.current = true;
      setQ(initial);
      check(initial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  async function check(value?: string) {
    const query = (value ?? q).trim();
    if (!query) { setError("Paste a token address or a ticker first."); return; }
    setLoading(true); setError(""); setResult(null); setHolding(null);
    try {
      const res = await fetch(`/api/check?q=${encodeURIComponent(query)}`);
      const json = await res.json();
      if (!res.ok) { setError(json.error || "Something went wrong."); return; }
      setResult(json);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!connected || !publicKey || !result) { setHolding(null); return; }
    setHolding({ state: "loading" });
    fetch(`/api/holdings?wallet=${publicKey.toBase58()}&mint=${result.address}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.error) setHolding({ state: "error", error: j.error });
        else if (!j.holds) setHolding({ state: "none" });
        else setHolding({ state: "holds", balance: j.balance, valueUsd: result.priceUsd ? j.balance * result.priceUsd : undefined });
      })
      .catch(() => setHolding({ state: "error", error: "Could not reach Solana RPC." }));
  }, [connected, publicKey, result]);

  return (
    <main className="wrap">
      <header>
        <h1>Cek<span>Dulu</span></h1>
        <p className="sub">Check a Solana token before you buy it. Paste an address, get a plain-language verdict.</p>
        <span className="badge">Long Tail Hackathon · CoinGecko API × Superteam · Consumer track</span>
      </header>

      <section className="card">
        <label htmlFor="token-input">Token address or ticker (e.g. SOL, BONK)</label>
        <div className="input-row">
          <input
            id="token-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") check(); }}
            placeholder="So11111111111111111111111111111111111111112"
            autoComplete="off"
            spellCheck={false}
          />
          <button className="check" onClick={() => check()} disabled={loading}>
            {loading ? "Checking…" : "Check token"}
          </button>
        </div>
        <div className="chips">
          <span>Try:</span>
          {EXAMPLES.map((ex) => (
            <button key={ex.label} onClick={() => { setQ(ex.value); check(ex.value); }}>{ex.label}</button>
          ))}
        </div>
        {error && <div className="error">{error}</div>}
        {loading && <p className="loading">Fetching live data from CoinGecko, DexScreener, and Solana…</p>}
        {!result && !loading && (
          <p className="sources" style={{ marginTop: 14 }}>
            How it works: paste a token → live CoinGecko, DexScreener, and Solana data is scored on
            6 risk factors → you get a traffic-light verdict (HIJAU = green, KUNING = yellow,
            MERAH = red) with every factor and every point shown. No wallet needed.
          </p>
        )}
      </section>

      {result && (
        <>
          <div className={`verdict ${result.verdict}`}>
            <div className="big">{result.verdict}</div>
            <div className="gloss">{GLOSS[result.verdict]}</div>
            <div className="score">Risk score {result.score} / 100 — lower is safer</div>
            <div className="scorebar"><div style={{ width: `${result.score}%` }} /></div>
            <div className="why">{WHY[result.verdict]}</div>
            <button
              className="share"
              onClick={async () => {
                const url = `${window.location.origin}/?q=${result.address}`;
                try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
                catch { window.prompt("Copy this verdict link:", url); }
              }}
            >
              {copied ? "Link copied ✓" : "Copy share link for this verdict"}
            </button>
          </div>

          <section className="card">
            <div className="token-head">
              {result.imageUrl && (
                <img src={result.imageUrl} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} />
              )}
              <div>
                <div className="name">{result.name} {result.symbol && <span>({result.symbol})</span>}</div>
                <div className="addr">{result.address}</div>
                {result.resolvedFromTicker && <div className="addr">Ticker &ldquo;{result.resolvedFromTicker}&rdquo; resolved to this address (top Solana pool).</div>}
              </div>
            </div>
            <div className="stats">
              <div className="stat"><div className="k">Price</div><div className="v">{result.priceUsd !== null ? fmtUsd(result.priceUsd) : "—"}</div></div>
              <div className="stat"><div className="k">Market cap</div><div className="v">{fmtUsd(result.marketCapUsd)}</div></div>
              <div className="stat"><div className="k">Fully diluted value</div><div className="v">{fmtUsd(result.fdvUsd)}</div></div>
              <div className="stat"><div className="k">Volume, 24h</div><div className="v">{fmtUsd(result.volume24hUsd)}</div></div>
            </div>
            {result.topPool && (
              <p className="sources" style={{ marginTop: 12 }}>
                Top pool: {result.topPool.dex} · liquidity {fmtUsd(result.topPool.liquidityUsd)} · pair {result.topPool.pairAddress.slice(0, 8)}…
              </p>
            )}
          </section>

          <section className="card">
            <h2>Why this verdict — every factor, every point</h2>
            <p className="sources">No black box. Each line shows the live number and the risk points it adds.</p>
            {result.factors.map((f) => (
              <div className="factor" key={f.id}>
                <div className="row">
                  <span className="label">{f.label}</span>
                  <span className={`pts ${f.status}`}>{f.points === 0 && f.status !== "unknown" ? "0 pts — OK" : `+${f.points} / ${f.maxPoints} pts`}</span>
                </div>
                <div className="val">{f.value}</div>
                <div className="detail">{f.detail}</div>
              </div>
            ))}
          </section>

          <section className="card">
            <div className="wallet-box">
              <div>
                <h2>Do you already hold it?</h2>
                <p className="note">Connect a wallet (Phantom / Solflare) to see your balance of this token. Optional — the verdict above works without a wallet.</p>
              </div>
              <WalletMultiButton />
            </div>
            {connected && holding?.state === "loading" && <p className="loading">Checking your wallet…</p>}
            {connected && holding?.state === "holds" && (
              <p style={{ marginTop: 12 }}>You hold <strong>{holding.balance?.toLocaleString()} {result.symbol}</strong>
                {holding.valueUsd !== undefined && <> — worth about {fmtUsd(holding.valueUsd)}</>}. PnL is not shown: your buy price is unknown to this app.</p>
            )}
            {connected && holding?.state === "none" && <p style={{ marginTop: 12 }}>You don&rsquo;t hold this token in the connected wallet.</p>}
            {connected && holding?.state === "error" && <p style={{ marginTop: 12 }}>{holding.error}</p>}
          </section>

          <section className="card">
            <h2>Sources</h2>
            <ul className="sources">
              {result.sources.map((s) => (
                <li key={s.name}><a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> — {s.what}</li>
              ))}
            </ul>
            <p className="sources">
              Data: CoinGecko API · DexScreener · Solana. Checked at {new Date(result.fetchedAt).toLocaleString()}.
              {result.keyMode === "demo" ? " Demo mode: holder concentration is not checked yet — it needs the CoinGecko Analyst key." : " Analyst mode: holder data included."}
            </p>
          </section>
        </>
      )}

      <footer>
        Not financial advice. CekDulu is a risk checklist built from live public data.
        Built for the Long Tail hackathon (CoinGecko API × Superteam), 1–15 Dec 2026.
        <br />
        <a href="https://youtube.com/shorts/UJiqVeMqK7w" target="_blank" rel="noreferrer">Demo video</a>
        {" · "}
        <a href="https://github.com/robiyal/cek-token-solana" target="_blank" rel="noreferrer">Source on GitHub</a>
      </footer>
    </main>
  );
}
