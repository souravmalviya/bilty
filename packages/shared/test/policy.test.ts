import { describe, expect, it } from 'vitest';
import { DEFAULT_WEIGHTS } from '../src/auction.js';
import { evaluatePolicy, type PolicyInput } from '../src/policy.js';
import type { Bid, CarrierProfile, Load } from '../src/types.js';

const NOW = 1_000_000;

const load: Load = {
  id: 'load-1',
  from: 'JNPT',
  to: 'Bhiwandi',
  size: '40ft',
  pickupWindow: { start: NOW, end: NOW + 3_600_000 },
  maxBudget: 6_000_000n,
  shipperAccountId: '0.0.1001',
  shipperAddress: '0x1111111111111111111111111111111111111111',
  receiverAddress: '0x2222222222222222222222222222222222222222',
  createdAt: NOW - 120_000,
};

function carrier(ensName: string, overrides: Partial<CarrierProfile> = {}): CarrierProfile {
  return {
    ensName,
    address: '0x3333333333333333333333333333333333333333',
    sizes: ['20ft', '40ft'],
    status: 'active',
    reputation: { jobs: 10, onTimeBps: 9_500, disputes: 0 },
    usdcAssociated: true,
    ...overrides,
  };
}

function bid(
  carrierName: string,
  price: bigint,
  etaMinutes = 120,
  overrides: Partial<Bid> = {},
): Bid {
  return {
    loadId: 'load-1',
    carrierName,
    price,
    etaMinutes,
    expiresAt: NOW + 60_000,
    submittedAt: NOW - 30_000,
    signature: '0x',
    ...overrides,
  };
}

function input(overrides: Partial<PolicyInput> = {}): PolicyInput {
  return {
    load,
    bids: [bid('c1', 4_200_000n, 120), bid('c2', 3_800_000n, 150), bid('c3', 5_000_000n, 90)],
    carriers: new Map([
      ['c1', carrier('c1')],
      ['c2', carrier('c2', { reputation: { jobs: 10, onTimeBps: 7_000, disputes: 1 } })],
      ['c3', carrier('c3', { reputation: { jobs: 10, onTimeBps: 9_800, disputes: 0 } })],
    ]),
    shipperPolicy: {
      minReputationBps: 5_000,
      approvalThreshold: 10_000_000n,
      weights: DEFAULT_WEIGHTS,
    },
    brokerState: { feeBps: 500, paused: false },
    now: NOW,
    ...overrides,
  };
}

const codes = (result: ReturnType<typeof evaluatePolicy>) => result.reasons.map((r) => r.code);

describe('evaluatePolicy', () => {
  it('R6 and R8: awards the highest score with the worked example amounts', () => {
    const result = evaluatePolicy(input());
    expect(result.decision).toBe('award');
    expect(result.winner).toEqual({
      carrierName: 'c1',
      price: 4_200_000n,
      fee: 210_000n,
      total: 4_410_000n,
      score: 8_873,
    });
    expect(result.ranking.map((s) => s.bid.carrierName)).toEqual(['c1', 'c3', 'c2']);
    expect(codes(result)).toEqual(['WINNER', 'AWARDED']);
  });

  it('R1: rejects everything while the broker is paused', () => {
    const result = evaluatePolicy(input({ brokerState: { feeBps: 500, paused: true } }));
    expect(result.decision).toBe('reject');
    expect(result.winner).toBeUndefined();
    expect(codes(result)).toEqual(['BROKER_PAUSED']);
  });

  it('R2: rejects when there are no bids', () => {
    const result = evaluatePolicy(input({ bids: [] }));
    expect(result.decision).toBe('reject');
    expect(codes(result)).toEqual(['NO_BIDS']);
  });

  it('R3: drops each kind of ineligible bid with its own code', () => {
    const carriers = new Map([
      ['ok', carrier('ok')],
      ['suspended', carrier('suspended', { status: 'suspended' })],
      ['small', carrier('small', { sizes: ['20ft'] })],
      ['lowrep', carrier('lowrep', { reputation: { jobs: 9, onTimeBps: 5_500, disputes: 1 } })],
      ['noassoc', carrier('noassoc', { usdcAssociated: false })],
      ['late', carrier('late')],
      ['zero', carrier('zero')],
      ['other', carrier('other')],
    ]);
    const bids = [
      bid('ok', 4_000_000n),
      bid('suspended', 3_000_000n),
      bid('small', 3_000_000n),
      bid('lowrep', 3_000_000n),
      bid('noassoc', 3_000_000n),
      bid('late', 3_000_000n, 120, { expiresAt: NOW }),
      bid('zero', 0n),
      bid('other', 3_000_000n, 120, { loadId: 'load-2' }),
      bid('ghost', 3_000_000n),
    ];
    const result = evaluatePolicy(input({ bids, carriers }));
    const dropped = Object.fromEntries(
      result.reasons.filter((r) => r.rule === 'R3').map((r) => [r.carrierName, r.code]),
    );
    expect(dropped).toEqual({
      suspended: 'CARRIER_SUSPENDED',
      small: 'WRONG_SIZE',
      lowrep: 'BELOW_MIN_REPUTATION',
      noassoc: 'USDC_NOT_ASSOCIATED',
      late: 'BID_EXPIRED',
      zero: 'INVALID_BID',
      other: 'WRONG_LOAD',
      ghost: 'UNKNOWN_CARRIER',
    });
    expect(result.decision).toBe('award');
    expect(result.winner?.carrierName).toBe('ok');
  });

  it('R3: uses only the newest bid from each carrier', () => {
    const bids = [
      bid('c1', 4_200_000n, 120, { submittedAt: NOW - 30_000 }),
      bid('c1', 3_990_000n, 120, { submittedAt: NOW - 5_000 }),
    ];
    const result = evaluatePolicy(input({ bids }));
    expect(result.winner?.price).toBe(3_990_000n);
    expect(result.reasons[0]).toMatchObject({ rule: 'R3', code: 'SUPERSEDED', carrierName: 'c1' });
  });

  it('R4: drops bids over budget once the fee is added, and allows exactly the budget', () => {
    const exact = evaluatePolicy(
      input({ load: { ...load, maxBudget: 4_410_000n }, bids: [bid('c1', 4_200_000n)] }),
    );
    expect(exact.decision).toBe('award');

    const over = evaluatePolicy(
      input({ load: { ...load, maxBudget: 4_409_999n }, bids: [bid('c1', 4_200_000n)] }),
    );
    expect(over.decision).toBe('reject');
    expect(codes(over)).toEqual(['OVER_BUDGET', 'NO_ELIGIBLE_BIDS']);
  });

  it('R5: rejects when every bid is dropped', () => {
    const result = evaluatePolicy(
      input({ bids: [bid('c1', 4_000_000n, 120, { expiresAt: NOW - 1 })] }),
    );
    expect(result.decision).toBe('reject');
    expect(result.ranking).toEqual([]);
    expect(codes(result)).toEqual(['BID_EXPIRED', 'NO_ELIGIBLE_BIDS']);
  });

  it('R7: asks for human approval at or above the threshold', () => {
    const policy = { minReputationBps: 5_000, weights: DEFAULT_WEIGHTS };
    const atThreshold = evaluatePolicy(
      input({ shipperPolicy: { ...policy, approvalThreshold: 4_410_000n } }),
    );
    expect(atThreshold.decision).toBe('needs_approval');
    expect(atThreshold.winner?.carrierName).toBe('c1');
    expect(codes(atThreshold)).toEqual(['WINNER', 'HUMAN_APPROVAL_REQUIRED']);

    const justBelow = evaluatePolicy(
      input({ shipperPolicy: { ...policy, approvalThreshold: 4_410_001n } }),
    );
    expect(justBelow.decision).toBe('award');
  });

  it('is deterministic and does not change its input', () => {
    const frozen = input({ bids: Object.freeze([...input().bids]) });
    expect(evaluatePolicy(frozen)).toEqual(evaluatePolicy(frozen));
  });

  it('rejects a bad fee rate instead of guessing', () => {
    expect(() => evaluatePolicy(input({ brokerState: { feeBps: 20_000, paused: false } }))).toThrow(
      RangeError,
    );
  });
});
