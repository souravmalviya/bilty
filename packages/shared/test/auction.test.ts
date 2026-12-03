import { describe, expect, it } from 'vitest';
import {
  counterTarget,
  DEFAULT_WEIGHTS,
  medianPrice,
  rankBids,
  reputationScore,
  type RankInput,
} from '../src/auction.js';
import type { Bid, Reputation } from '../src/types.js';

function bid(carrierName: string, price: bigint, etaMinutes: number, submittedAt = 1_000): Bid {
  return {
    loadId: 'load-1',
    carrierName,
    price,
    etaMinutes,
    expiresAt: 999_999,
    submittedAt,
    signature: '0x',
  };
}

const rep = (onTimeBps: number, disputes = 0): Reputation => ({ jobs: 10, onTimeBps, disputes });

describe('medianPrice and counterTarget', () => {
  it('takes the middle price, or the rounded-down average of the two middle prices', () => {
    expect(medianPrice([5_000_000n, 4_000_000n, 4_200_000n])).toBe(4_200_000n);
    expect(medianPrice([4_000_000n, 5_000_000n])).toBe(4_500_000n);
    expect(medianPrice([3n, 4n])).toBe(3n);
    expect(() => medianPrice([])).toThrow();
  });

  it('sets the counter 5% under the median by default', () => {
    expect(counterTarget([4_000_000n, 4_200_000n, 5_000_000n])).toBe(3_990_000n);
    expect(counterTarget([4_000_000n, 5_000_000n])).toBe(4_275_000n);
    expect(counterTarget([4_000_000n], 1_000)).toBe(3_600_000n);
  });
});

describe('reputationScore', () => {
  it('subtracts 1000 per dispute and stays between 0 and 10000', () => {
    expect(reputationScore(rep(9_166))).toBe(9_166);
    expect(reputationScore(rep(9_166, 2))).toBe(7_166);
    expect(reputationScore(rep(9_166, 10))).toBe(0);
    expect(reputationScore(rep(20_000))).toBe(10_000);
    expect(reputationScore(rep(Number.NaN))).toBe(0);
  });
});

describe('rankBids', () => {
  // Scores worked out by hand: minPrice 3.80 USDC, minEta 90 minutes, weights 50/20/30.
  // c1: price 9047, eta 7500, rep 9500 -> 8873
  // c2: price 10000, eta 6000, rep 6000 (one dispute) -> 8000
  // c3: price 7600, eta 10000, rep 9800 -> 8740
  const entries: RankInput[] = [
    { bid: bid('c1', 4_200_000n, 120), reputation: rep(9_500) },
    { bid: bid('c2', 3_800_000n, 150), reputation: rep(7_000, 1) },
    { bid: bid('c3', 5_000_000n, 90), reputation: rep(9_800) },
  ];

  it('scores each part in basis points and ranks best first', () => {
    const ranked = rankBids(entries, DEFAULT_WEIGHTS);
    expect(ranked.map((s) => [s.bid.carrierName, s.score])).toEqual([
      ['c1', 8_873],
      ['c3', 8_740],
      ['c2', 8_000],
    ]);
    expect(ranked[0]).toMatchObject({ priceScore: 9_047, etaScore: 7_500, reputationScore: 9_500 });
  });

  it('breaks a score tie by lower price', () => {
    const etaOnly = { price: 0, eta: 10_000, reputation: 0 };
    const ranked = rankBids(
      [
        { bid: bid('a', 5_000_000n, 60), reputation: rep(9_000) },
        { bid: bid('b', 4_000_000n, 60), reputation: rep(9_000) },
      ],
      etaOnly,
    );
    expect(ranked.map((s) => s.bid.carrierName)).toEqual(['b', 'a']);
  });

  it('then by earlier bid, then by name', () => {
    const same = (name: string, at: number): RankInput => ({
      bid: bid(name, 4_000_000n, 60, at),
      reputation: rep(9_000),
    });
    expect(rankBids([same('a', 2_000), same('b', 1_000)]).map((s) => s.bid.carrierName)).toEqual([
      'b',
      'a',
    ]);
    expect(rankBids([same('b', 1_000), same('a', 1_000)]).map((s) => s.bid.carrierName)).toEqual([
      'a',
      'b',
    ]);
  });

  it('rejects weights that do not add up to 10000 and invalid bids', () => {
    expect(() => rankBids(entries, { price: 5_000, eta: 5_000, reputation: 1 })).toThrow(
      RangeError,
    );
    expect(() => rankBids([{ bid: bid('z', 0n, 60), reputation: rep(9_000) }])).toThrow(RangeError);
    expect(() => rankBids([{ bid: bid('z', 1n, 0), reputation: rep(9_000) }])).toThrow(RangeError);
  });

  it('returns an empty list for no bids', () => {
    expect(rankBids([])).toEqual([]);
  });
});
