// Profit and loss, treasury value and runway, computed from the broker's ledger lines.
// USDC minor units count as USD micros (1 USDC = 1 USD for testnet accounting); HBAR is
// converted with the mirror node exchange rate. All maths is bigint.
import type { LedgerEntry, LedgerKind, UnixMs } from './types.js';

/** Mirror node exchange rate: `hbarEquivalent` HBAR is worth `centEquivalent` US cents. */
export interface HbarRate {
  centEquivalent: number;
  hbarEquivalent: number;
}

const TINYBARS_PER_HBAR = 100_000_000n;
const USD_MICROS_PER_CENT = 10_000n;
const DAY_MS = 86_400_000;

export function tinybarsToUsdMicros(tinybars: bigint, rate: HbarRate): bigint {
  return (
    (tinybars * BigInt(rate.centEquivalent) * USD_MICROS_PER_CENT) /
    (BigInt(rate.hbarEquivalent) * TINYBARS_PER_HBAR)
  );
}

export function entryUsdMicros(entry: LedgerEntry, rate: HbarRate): bigint {
  return entry.asset === 'USDC' ? entry.amount : tinybarsToUsdMicros(entry.amount, rate);
}

export interface PnlSummary {
  revenueUsd: bigint;
  costUsd: bigint;
  netUsd: bigint;
  /** Revenue from counterparties that are not the builder's own wallets. */
  externalRevenueUsd: bigint;
  revenueByKind: Partial<Record<LedgerKind, bigint>>;
  costByKind: Partial<Record<LedgerKind, bigint>>;
  /** Distinct external payers, for the "revenue from other teams" proof. */
  externalPayers: string[];
  entries: number;
}

export function summarizeLedger(entries: readonly LedgerEntry[], rate: HbarRate): PnlSummary {
  const summary: PnlSummary = {
    revenueUsd: 0n,
    costUsd: 0n,
    netUsd: 0n,
    externalRevenueUsd: 0n,
    revenueByKind: {},
    costByKind: {},
    externalPayers: [],
    entries: entries.length,
  };
  const payers = new Set<string>();
  for (const entry of entries) {
    const usd = entryUsdMicros(entry, rate);
    if (entry.type === 'REV') {
      summary.revenueUsd += usd;
      summary.revenueByKind[entry.kind] = (summary.revenueByKind[entry.kind] ?? 0n) + usd;
      if (entry.external) {
        summary.externalRevenueUsd += usd;
        payers.add(entry.counterparty);
      }
    } else {
      summary.costUsd += usd;
      summary.costByKind[entry.kind] = (summary.costByKind[entry.kind] ?? 0n) + usd;
    }
  }
  summary.netUsd = summary.revenueUsd - summary.costUsd;
  summary.externalPayers = [...payers].sort();
  return summary;
}

/** Floor so a broker with almost no history does not report an endless runway. 0.05 USD a day. */
export const MIN_DAILY_COST_USD_MICROS = 50_000n;

/**
 * Average daily cost over the trailing window (default 3 days). If the broker is younger than
 * the window, the cost is spread over its actual age, counted as at least one full day, so one
 * busy hour is not mistaken for a daily burn rate.
 */
export function averageDailyCostUsd(
  entries: readonly LedgerEntry[],
  rate: HbarRate,
  now: UnixMs,
  windowDays = 3,
): bigint {
  const windowStart = now - windowDays * DAY_MS;
  const costs = entries.filter((e) => e.type === 'COST' && e.ts >= windowStart);
  const firstTs = entries.reduce((min, e) => Math.min(min, e.ts), now);
  const spanMs = Math.max(DAY_MS, Math.min(now - firstTs, windowDays * DAY_MS));
  const total = costs.reduce((sum, e) => sum + entryUsdMicros(e, rate), 0n);
  const daily = (total * BigInt(DAY_MS)) / BigInt(spanMs);
  return daily > MIN_DAILY_COST_USD_MICROS ? daily : MIN_DAILY_COST_USD_MICROS;
}

/** Days the treasury lasts at the current burn, to two decimals. */
export function runwayDays(treasuryUsd: bigint, dailyCostUsd: bigint): number {
  if (dailyCostUsd <= 0n) return Number.POSITIVE_INFINITY;
  return Number((treasuryUsd * 100n) / dailyCostUsd) / 100;
}
