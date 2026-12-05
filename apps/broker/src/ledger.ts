// The broker's own books: every revenue and cost line goes to the public HCS ledger topic.
// P&L, treasury, runway and the pricing tier are all derived from these lines plus live balances.
import { EventEmitter } from 'node:events';
import {
  averageDailyCostUsd,
  decodeHcs,
  ledgerEntryFromHcs,
  ledgerEntryToHcs,
  runwayDays,
  summarizeLedger,
  tierForRunway,
  tinybarsToUsdMicros,
  type HbarRate,
  type LedgerEntry,
  type PnlSummary,
  type TierPolicy,
} from '@bilty/shared';
import { config } from './config.js';
import { balancesOf, gasMeter, hbarRate, mirrorGet, publish, topicId } from './hedera.js';
import { boughtHbarPrice } from './inputs.js';

const entries: LedgerEntry[] = [];
export const ledgerEvents = new EventEmitter();

export async function record(
  entry: Omit<LedgerEntry, 'ts'> & { ts?: number },
): Promise<LedgerEntry> {
  const full: LedgerEntry = { ...entry, ts: entry.ts ?? Date.now() };
  entries.push(full);
  ledgerEvents.emit('entry', full);
  await publish('ledger', ledgerEntryToHcs(full));
  return full;
}

export function ledgerEntries(): LedgerEntry[] {
  return [...entries].sort((a, b) => b.ts - a.ts);
}

/** Rebuilds the ledger from the HCS topic, so the P&L survives restarts and matches HashScan. */
export async function loadLedgerFromHcs(): Promise<number> {
  const topic = topicId('ledger');
  if (!topic) return 0;
  let next: string | null = `/api/v1/topics/${topic}/messages?limit=100&order=asc`;
  while (next) {
    const page: {
      messages?: { message: string }[];
      links?: { next: string | null };
    } | null = await mirrorGet(next);
    for (const item of page?.messages ?? []) {
      const message = decodeHcs(item.message);
      const entry = message ? ledgerEntryFromHcs(message) : null;
      if (entry) entries.push(entry);
    }
    next = page?.links?.next ?? null;
  }
  return entries.length;
}

/** Writes the gas the broker has paid since the last batch as one COST line. */
export async function flushGas(): Promise<void> {
  await gasMeter.resolve();
  const batch = gasMeter.take();
  if (!batch) return;
  await record({
    type: 'COST',
    kind: 'gas',
    amount: batch.tinybars,
    asset: 'HBAR',
    counterparty: 'hedera-network',
    external: false,
    tx: batch.lastTx,
    note: `${batch.count} transactions`,
  });
}

export interface Finance {
  balances: { tinybars: bigint; usdc: bigint };
  rate: HbarRate;
  treasuryUsd: bigint;
  dailyCostUsd: bigint;
  runwayDays: number;
  /** True when a demo override replaces the real runway. */
  simulated: boolean;
  tier: TierPolicy;
  pnl: PnlSummary;
  /** Where the HBAR price used for the treasury came from. */
  priceSource: string;
}

let runwayOverride: number | null = null;
let cached: { at: number; value: Finance } | null = null;
let lastTier: string | null = null;

/** Demo only: pretend the runway is `days` to show adaptive pricing. `null` turns it off. */
export function setRunwayOverride(days: number | null): void {
  runwayOverride = days;
  cached = null;
}

export async function finance(force = false): Promise<Finance> {
  if (!force && cached && Date.now() - cached.at < 15_000) return cached.value;
  const [balances, mirrorRate] = await Promise.all([
    config.PREVIEW_MODE
      ? Promise.resolve({ tinybars: 100n * 100_000_000n, usdc: 0n })
      : balancesOf(config.BROKER_ACCOUNT_ID),
    hbarRate(),
  ]);
  // Prefer the HBAR price the broker bought over x402 from another agent; else the mirror node rate.
  const bought = boughtHbarPrice();
  const rate: HbarRate = bought
    ? { centEquivalent: Math.round(bought.usdPerHbar * 1_000_000), hbarEquivalent: 10_000 }
    : mirrorRate;
  const treasuryUsd = balances.usdc + tinybarsToUsdMicros(balances.tinybars, rate);
  const dailyCostUsd = averageDailyCostUsd(entries, rate, Date.now());
  const runway = runwayOverride ?? runwayDays(treasuryUsd, dailyCostUsd);
  const tier = tierForRunway(runway);
  const value: Finance = {
    balances,
    rate,
    treasuryUsd,
    dailyCostUsd,
    runwayDays: runway,
    simulated: runwayOverride !== null,
    tier,
    pnl: summarizeLedger(entries, rate),
    priceSource: bought ? `${bought.source} (bought over x402)` : 'Hedera mirror node',
  };
  cached = { at: Date.now(), value };

  if (lastTier !== null && lastTier !== tier.tier) {
    void publish('decisions', {
      v: 1,
      t: 'PRICING',
      ts: Date.now(),
      tier: tier.tier,
      feeBps: tier.feeBps,
      runwayDays: Number.isFinite(runway) ? Math.round(runway * 100) / 100 : null,
      simulated: runwayOverride !== null,
    });
  }
  lastTier = tier.tier;
  return value;
}
