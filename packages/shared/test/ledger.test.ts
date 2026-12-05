import { describe, expect, it } from 'vitest';
import { decodeHcs, encodeHcs, ledgerEntryFromHcs, ledgerEntryToHcs } from '../src/hcs.js';
import { entityIdToEvmAddress, hashscanUrl } from '../src/hedera.js';
import { findLane } from '../src/lanes.js';
import {
  averageDailyCostUsd,
  MIN_DAILY_COST_USD_MICROS,
  runwayDays,
  summarizeLedger,
  tinybarsToUsdMicros,
  type HbarRate,
} from '../src/ledger.js';
import { tierForRunway } from '../src/pricing.js';
import type { LedgerEntry } from '../src/types.js';

// 1 HBAR = 5 cents (12 cents per 30 HBAR would also do; this keeps the numbers easy).
const RATE: HbarRate = { centEquivalent: 5, hbarEquivalent: 1 };
const DAY = 86_400_000;
const NOW = 10 * DAY;

const entry = (overrides: Partial<LedgerEntry>): LedgerEntry => ({
  type: 'REV',
  kind: 'broker_fee',
  amount: 0n,
  asset: 'USDC',
  counterparty: '0.0.1',
  external: false,
  tx: null,
  ts: NOW - DAY,
  ...overrides,
});

describe('ledger maths', () => {
  it('converts tinybars to USD micros with the mirror node rate', () => {
    expect(tinybarsToUsdMicros(100_000_000n, RATE)).toBe(50_000n); // 1 HBAR = 0.05 USD
  });

  it('separates external revenue from internal revenue', () => {
    const summary = summarizeLedger(
      [
        entry({ amount: 210_000n }),
        entry({ kind: 'x402_quote', amount: 50_000n, external: true, counterparty: '0.0.77' }),
        entry({ type: 'COST', kind: 'gas', asset: 'HBAR', amount: 200_000_000n }),
      ],
      RATE,
    );
    expect(summary.revenueUsd).toBe(260_000n);
    expect(summary.externalRevenueUsd).toBe(50_000n);
    expect(summary.costUsd).toBe(100_000n);
    expect(summary.netUsd).toBe(160_000n);
    expect(summary.externalPayers).toEqual(['0.0.77']);
  });

  it('averages cost over the broker age, with a floor', () => {
    const costs = [
      entry({ type: 'COST', kind: 'gas', amount: 300_000n, ts: NOW - 2 * DAY }),
      entry({ type: 'COST', kind: 'gas', amount: 300_000n, ts: NOW - DAY }),
    ];
    expect(averageDailyCostUsd(costs, RATE, NOW)).toBe(300_000n); // 0.6 USD over 2 days
    expect(averageDailyCostUsd([], RATE, NOW)).toBe(MIN_DAILY_COST_USD_MICROS);
    // One busy hour on day one counts as that day's cost, not as an hourly rate times 24.
    const firstHour = [entry({ type: 'COST', kind: 'gas', amount: 100_000n, ts: NOW - 3_600_000 })];
    expect(averageDailyCostUsd(firstHour, RATE, NOW)).toBe(100_000n);
  });

  it('turns runway into a pricing tier', () => {
    expect(runwayDays(3_000_000n, 200_000n)).toBe(15);
    expect(tierForRunway(15).feeBps).toBe(500);
    expect(tierForRunway(10).tier).toBe('tight');
    expect(tierForRunway(5).feeBps).toBe(1_000);
    expect(tierForRunway(2).acceptNewLoads).toBe(false);
    expect(tierForRunway(null).tier).toBe('healthy');
  });
});

describe('HCS messages', () => {
  it('round-trips a ledger line through the HCS format', () => {
    const line = entry({ amount: 210_000n, jobId: 'job-1', tx: '0.0.5-1700000000-1' });
    const base64 = Buffer.from(encodeHcs(ledgerEntryToHcs(line))).toString('base64');
    const decoded = decodeHcs(base64);
    expect(decoded && ledgerEntryFromHcs(decoded)).toEqual(line);
  });

  it('drops the note to fit in one chunk, and rejects messages that still do not fit', () => {
    const fits = encodeHcs({ v: 1, t: 'POLICY', ts: 1, note: 'x'.repeat(2_000) });
    expect(fits.length).toBeLessThanOrEqual(1024);
    expect(() => encodeHcs({ v: 1, t: 'POLICY', ts: 1, blob: 'x'.repeat(2_000) })).toThrow();
  });

  it('ignores messages that are not Bilty messages', () => {
    expect(decodeHcs(Buffer.from('hello').toString('base64'))).toBeNull();
  });
});

describe('Hedera helpers and lanes', () => {
  it('maps token ids to EVM addresses and builds HashScan links', () => {
    expect(entityIdToEvmAddress('0.0.429274')).toBe('0x0000000000000000000000000000000000068cda');
    expect(hashscanUrl('transaction', '0.0.5@1700000000.123')).toBe(
      'https://hashscan.io/testnet/transaction/0.0.5-1700000000-123',
    );
  });

  it('finds lanes by code regardless of case', () => {
    expect(findLane('jnpt', 'Bhiwandi')?.distanceKm).toBe(55);
    expect(findLane('JNPT', 'Nowhere')).toBeUndefined();
  });
});
