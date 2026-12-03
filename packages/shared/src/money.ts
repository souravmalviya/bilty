// USDC money helpers. Amounts are bigint minor units; floats never touch money.
// Rounding always goes down, and the carrier's delivery tranche absorbs the remainder,
// so the parts of a job always add up to exactly what the shipper funds.
import type { Bps, UsdcMinor } from './types.js';

export const USDC_DECIMALS = 6;
export const USDC_UNIT: UsdcMinor = 1_000_000n;
export const BPS_DENOMINATOR = 10_000;
/** Share of the carrier price released at pickup (30%). The rest is released at delivery. */
export const PICKUP_TRANCHE_BPS: Bps = 3_000;

const BPS_DENOMINATOR_BIG = 10_000n;
const USDC_TEXT = /^(\d+)(?:\.(\d{1,6}))?$/;

/** Throws unless `bps` is an integer from 0 to 10_000. */
export function assertBps(bps: Bps, label = 'bps'): void {
  if (!Number.isInteger(bps) || bps < 0 || bps > BPS_DENOMINATOR) {
    throw new RangeError(`${label} must be an integer from 0 to 10000, got ${bps}`);
  }
}

/** Parses a decimal string such as "4.2" into minor units (4_200_000n). */
export function parseUsdc(text: string): UsdcMinor {
  const match = USDC_TEXT.exec(text.trim());
  if (!match) throw new Error(`Invalid USDC amount: "${text}"`);
  const [, whole = '0', fraction = ''] = match;
  return BigInt(whole) * USDC_UNIT + BigInt(fraction.padEnd(USDC_DECIMALS, '0'));
}

/** Formats minor units for display: 4_200_000n becomes "4.20", 1_234_567n becomes "1.234567". */
export function formatUsdc(amount: UsdcMinor): string {
  const sign = amount < 0n ? '-' : '';
  const abs = amount < 0n ? -amount : amount;
  const whole = abs / USDC_UNIT;
  const fraction = (abs % USDC_UNIT)
    .toString()
    .padStart(USDC_DECIMALS, '0')
    .replace(/0+$/, '')
    .padEnd(2, '0');
  return `${sign}${whole}.${fraction}`;
}

/** Returns `amount * bps / 10_000`, rounded down. */
export function applyBps(amount: UsdcMinor, bps: Bps): UsdcMinor {
  if (amount < 0n) throw new RangeError(`amount must not be negative, got ${amount}`);
  assertBps(bps);
  return (amount * BigInt(bps)) / BPS_DENOMINATOR_BIG;
}

/** The broker's fee on a carrier price. */
export function brokerFee(price: UsdcMinor, feeBps: Bps): UsdcMinor {
  return applyBps(price, feeBps);
}

/** Splits the carrier price into the pickup tranche (30%, rounded down) and the delivery tranche (the rest). */
export function splitCarrierPay(price: UsdcMinor): { pickup: UsdcMinor; delivery: UsdcMinor } {
  const pickup = applyBps(price, PICKUP_TRANCHE_BPS);
  return { pickup, delivery: price - pickup };
}

export interface PriceBreakdown {
  /** Carrier price. */
  price: UsdcMinor;
  /** Broker fee, paid at delivery. */
  fee: UsdcMinor;
  /** What the shipper funds into escrow: price plus fee. */
  total: UsdcMinor;
  /** Paid to the carrier at pickup. */
  pickup: UsdcMinor;
  /** Paid to the carrier at signed proof of delivery. */
  delivery: UsdcMinor;
}

/** Every amount in a job, derived from the carrier price and the broker fee rate. */
export function priceBreakdown(price: UsdcMinor, feeBps: Bps): PriceBreakdown {
  if (price <= 0n) throw new RangeError(`price must be positive, got ${price}`);
  const fee = brokerFee(price, feeBps);
  return { price, fee, total: price + fee, ...splitCarrierPay(price) };
}
