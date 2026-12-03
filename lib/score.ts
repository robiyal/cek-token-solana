// Transparent verdict engine. Every factor shows its raw number and the
// risk points it adds. Higher score = riskier. Nothing is a black box.
// Max score 100. Holders are only scored when CoinGecko top-holder data is
// available (Analyst key); without it the factor is shown as "not checked".

export type Factor = {
  id: string;
  label: string;
  value: string;
  detail: string;
  points: number;
  maxPoints: number;
  status: "good" | "warn" | "bad" | "unknown";
};

export type Verdict = "HIJAU" | "KUNING" | "MERAH";

export type ScoreInput = {
  liquidityUsd: number | null;
  hasPool: boolean;
  mintAuthority: string | null | undefined; // null = revoked, string = alive, undefined = unknown
  freezeAuthority: string | null | undefined;
  priceChange24h: number | null;
  sellRatio24h: number | null; // sells / (buys + sells), 0..1
  poolAgeMs: number | null; // pairCreatedAt epoch ms
  top10HolderShare: number | null; // 0..1, null when not available
};

export function scoreToken(input: ScoreInput): { score: number; verdict: Verdict; factors: Factor[] } {
  const factors: Factor[] = [];

  // 1. Liquidity — max 25
  let pts = 0;
  let status: Factor["status"] = "good";
  let value = "—";
  if (input.liquidityUsd === null || input.liquidityUsd <= 0) {
    pts = 25; status = "bad"; value = input.hasPool ? "pool exists, no liquidity reported" : "no pool found";
  } else {
    value = `$${Math.round(input.liquidityUsd).toLocaleString("en-US")}`;
    if (input.liquidityUsd >= 1_000_000) { pts = 0; status = "good"; }
    else if (input.liquidityUsd >= 100_000) { pts = 5; status = "warn"; }
    else if (input.liquidityUsd >= 10_000) { pts = 12; status = "warn"; }
    else { pts = 20; status = "bad"; }
  }
  factors.push({ id: "liquidity", label: "Liquidity (top pool)", value, detail: "Money in the biggest trading pool. Thin liquidity = price can crash on one sell.", points: pts, maxPoints: 25, status });

  // 2. Mint / freeze authority — max 12.
  // Calibrated 3 Dec 2026: regulated stablecoins (USDC/USDT) keep both
  // authorities live by design and must not read KUNING on that alone
  // (they scored 27 with a 17-point weight). A live mint is still the
  // strongest single rug signal, and combined with thin liquidity, a
  // price crash or a 1-hour-old pool it still lands a token in MERAH.
  pts = 0; status = "good"; value = "—";
  if (input.mintAuthority === undefined || input.freezeAuthority === undefined) {
    pts = 5; status = "unknown"; value = "could not check";
  } else {
    const mintAlive = input.mintAuthority !== null;
    const freezeAlive = input.freezeAuthority !== null;
    if (!mintAlive && !freezeAlive) { pts = 0; status = "good"; value = "both revoked"; }
    else {
      value = [mintAlive ? "mint LIVE" : "mint revoked", freezeAlive ? "freeze LIVE" : "freeze revoked"].join(" · ");
      pts = (mintAlive ? 8 : 0) + (freezeAlive ? 4 : 0);
      status = pts >= 8 ? "bad" : "warn";
    }
  }
  factors.push({ id: "authority", label: "Mint / freeze authority", value, detail: "A live mint authority can print new tokens. A live freeze authority can lock your tokens. (Regulated stablecoins keep these live by design — read the other factors too.)", points: pts, maxPoints: 12, status });

  // 3. Price change 24h — max 20
  pts = 0; status = "good"; value = "—";
  if (input.priceChange24h === null || input.priceChange24h === undefined) {
    pts = 5; status = "unknown"; value = "no 24h data";
  } else {
    value = `${input.priceChange24h > 0 ? "+" : ""}${input.priceChange24h.toFixed(1)}%`;
    if (input.priceChange24h >= -10) { pts = 0; status = "good"; }
    else if (input.priceChange24h >= -25) { pts = 5; status = "warn"; }
    else if (input.priceChange24h >= -50) { pts = 12; status = "warn"; }
    else { pts = 20; status = "bad"; }
  }
  factors.push({ id: "price24h", label: "Price change, 24h", value, detail: "A sharp 24h drop often means sellers are already leaving.", points: pts, maxPoints: 20, status });

  // 4. Sell pressure — max 15
  pts = 0; status = "good"; value = "—";
  if (input.sellRatio24h === null || input.sellRatio24h === undefined) {
    pts = 0; status = "unknown"; value = "no trade data";
  } else {
    value = `${Math.round(input.sellRatio24h * 100)}% sells`;
    if (input.sellRatio24h < 0.55) { pts = 0; status = "good"; }
    else if (input.sellRatio24h < 0.65) { pts = 5; status = "warn"; }
    else if (input.sellRatio24h < 0.75) { pts = 10; status = "warn"; }
    else { pts = 15; status = "bad"; }
  }
  factors.push({ id: "sells", label: "Sell pressure, 24h", value, detail: "Share of sells among all trades in 24h. Above 65% sells = heavy selling.", points: pts, maxPoints: 15, status });

  // 5. Pool age — max 15
  pts = 0; status = "good"; value = "—";
  if (input.poolAgeMs === null || input.poolAgeMs === undefined) {
    pts = 5; status = "unknown"; value = "no pool data";
  } else {
    const days = (Date.now() - input.poolAgeMs) / 86_400_000;
    value = days < 1 ? `${Math.max(1, Math.round(days * 24))}h old` : `${Math.round(days)}d old`;
    if (days > 180) { pts = 0; status = "good"; }
    else if (days > 30) { pts = 3; status = "good"; }
    else if (days > 7) { pts = 8; status = "warn"; }
    else if (days > 1) { pts = 12; status = "bad"; }
    else { pts = 15; status = "bad"; }
  }
  factors.push({ id: "age", label: "Pool age", value, detail: "Brand-new pools are the most common rug territory. Older pools have survived longer.", points: pts, maxPoints: 15, status });

  // 6. Top-10 holder concentration — max 15, only with Analyst key data
  pts = 0; status = "good"; value = "—";
  if (input.top10HolderShare === null || input.top10HolderShare === undefined) {
    factors.push({ id: "holders", label: "Top-10 holder share", value: "not checked in V1", detail: "Needs CoinGecko Analyst key (top_holders endpoint). Not scored — no number is invented.", points: 0, maxPoints: 15, status: "unknown" });
  } else {
    value = `${Math.round(input.top10HolderShare * 100)}% of supply`;
    if (input.top10HolderShare < 0.2) { pts = 0; status = "good"; }
    else if (input.top10HolderShare < 0.35) { pts = 5; status = "good"; }
    else if (input.top10HolderShare < 0.5) { pts = 10; status = "warn"; }
    else { pts = 15; status = "bad"; }
    factors.push({ id: "holders", label: "Top-10 holder share", value, detail: "If a few wallets hold most of the supply, one of them selling can crash the price.", points: pts, maxPoints: 15, status });
  }

  const score = factors.reduce((s, f) => s + f.points, 0);
  const verdict: Verdict = score <= 24 ? "HIJAU" : score <= 49 ? "KUNING" : "MERAH";
  return { score, verdict, factors };
}
