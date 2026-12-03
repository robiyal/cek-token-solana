// Solana address validation: base58, 32-44 chars, no 0/O/I/l.
const BASE58 = /^[1-9A-HJ-NP-Za-z]{32,44}$/;

export function isSolanaAddress(s: string): boolean {
  return BASE58.test(s.trim());
}

export function isTicker(s: string): boolean {
  return /^[A-Za-z0-9]{2,12}$/.test(s.trim());
}

export function fmtUsd(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n >= 0.0001) return `$${n.toFixed(4)}`;
  return `$${n.toExponential(2)}`;
}

export function fmtPct(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toFixed(1)}%`;
}

export function fmtAge(ms: number | null | undefined): string {
  if (!ms) return "—";
  const days = (Date.now() - ms) / 86_400_000;
  if (days < 1) return `${Math.max(1, Math.round(days * 24))}h old`;
  if (days < 30) return `${Math.round(days)}d old`;
  if (days < 365) return `${(days / 30).toFixed(1)}mo old`;
  return `${(days / 365).toFixed(1)}y old`;
}
