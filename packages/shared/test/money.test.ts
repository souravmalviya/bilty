import { describe, expect, it } from 'vitest';
import {
  applyBps,
  assertBps,
  formatUsdc,
  parseUsdc,
  priceBreakdown,
  splitCarrierPay,
} from '../src/money.js';

describe('parseUsdc', () => {
  it('parses whole and decimal amounts into minor units', () => {
    expect(parseUsdc('4.2')).toBe(4_200_000n);
    expect(parseUsdc('20')).toBe(20_000_000n);
    expect(parseUsdc('0.000001')).toBe(1n);
    expect(parseUsdc(' 1.5 ')).toBe(1_500_000n);
  });

  it('rejects negatives, exponents, extra decimals and junk', () => {
    for (const bad of ['-1', '1e3', '1.2345678', '1.', '.5', 'abc', '', '1,000']) {
      expect(() => parseUsdc(bad), bad).toThrow();
    }
  });
});

describe('formatUsdc', () => {
  it('shows at least two decimals and trims trailing zeros', () => {
    expect(formatUsdc(4_200_000n)).toBe('4.20');
    expect(formatUsdc(1_234_567n)).toBe('1.234567');
    expect(formatUsdc(20_000_000n)).toBe('20.00');
    expect(formatUsdc(0n)).toBe('0.00');
    expect(formatUsdc(1n)).toBe('0.000001');
  });

  it('formats negative amounts for net P&L', () => {
    expect(formatUsdc(-210_000n)).toBe('-0.21');
  });

  it('round-trips with parseUsdc', () => {
    for (const amount of [1n, 999_999n, 4_410_000n, 123_456_789n]) {
      expect(parseUsdc(formatUsdc(amount))).toBe(amount);
    }
  });
});

describe('applyBps and assertBps', () => {
  it('rounds down', () => {
    expect(applyBps(999n, 500)).toBe(49n);
    expect(applyBps(4_200_000n, 0)).toBe(0n);
    expect(applyBps(4_200_000n, 10_000)).toBe(4_200_000n);
  });

  it('rejects bad inputs', () => {
    expect(() => applyBps(-1n, 500)).toThrow(RangeError);
    expect(() => assertBps(10_001)).toThrow(RangeError);
    expect(() => assertBps(-1)).toThrow(RangeError);
    expect(() => assertBps(1.5)).toThrow(RangeError);
  });
});

describe('priceBreakdown', () => {
  it('matches the worked example in specs/DESIGN.md section 3', () => {
    expect(priceBreakdown(4_200_000n, 500)).toEqual({
      price: 4_200_000n,
      fee: 210_000n,
      total: 4_410_000n,
      pickup: 1_260_000n,
      delivery: 2_940_000n,
    });
  });

  it('lets the delivery tranche absorb rounding so nothing is lost', () => {
    const { pickup, delivery } = splitCarrierPay(1_000_001n);
    expect(pickup).toBe(300_000n);
    expect(delivery).toBe(700_001n);
    expect(pickup + delivery).toBe(1_000_001n);
  });

  it('always adds up to what the shipper funds', () => {
    for (const price of [1n, 7n, 3_333_333n, 5_999_999n]) {
      const b = priceBreakdown(price, 750);
      expect(b.pickup + b.delivery + b.fee).toBe(b.total);
    }
  });

  it('rejects a zero price', () => {
    expect(() => priceBreakdown(0n, 500)).toThrow(RangeError);
  });
});
