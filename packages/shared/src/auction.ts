// Auction maths: the counter-offer price rule and bid scoring.
// Integer maths only, so every carrier and judge gets the same ranking from the same bids.
import { applyBps, assertBps, BPS_DENOMINATOR } from './money.js';
import type { Bid, Bps, Reputation, ScoreWeights, UsdcMinor } from './types.js';

/** Counter target is the median bid minus this much (5%). */
export const DEFAULT_COUNTER_BPS: Bps = 500;
export const DEFAULT_WEIGHTS: ScoreWeights = { price: 5_000, eta: 2_000, reputation: 3_000 };
/** Reputation points removed per dispute. */
export const DISPUTE_PENALTY_BPS: Bps = 1_000;

/** Median price, rounded down when there is an even number of prices. */
export function medianPrice(prices: readonly UsdcMinor[]): UsdcMinor {
  if (prices.length === 0) throw new Error('medianPrice needs at least one price');
  const sorted = [...prices].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid]!;
  if (sorted.length % 2 === 1) return upper;
  return (sorted[mid - 1]! + upper) / 2n;
}

/**
 * The counter-offer price: median bid minus `counterBps`, rounded down.
 * The LLM writes the counter message, but this number is what the message must contain.
 */
export function counterTarget(
  prices: readonly UsdcMinor[],
  counterBps: Bps = DEFAULT_COUNTER_BPS,
): UsdcMinor {
  assertBps(counterBps, 'counterBps');
  return applyBps(medianPrice(prices), BPS_DENOMINATOR - counterBps);
}

/**
 * One number for a carrier's track record: on-time rate minus a penalty per dispute,
 * kept between 0 and 10_000. Reputation comes from ENS records, so it is clamped, not trusted.
 */
export function reputationScore(rep: Reputation): number {
  const onTime = Number.isFinite(rep.onTimeBps) ? Math.trunc(rep.onTimeBps) : 0;
  const disputes = Number.isFinite(rep.disputes) ? Math.max(0, Math.trunc(rep.disputes)) : 0;
  const raw = onTime - disputes * DISPUTE_PENALTY_BPS;
  return Math.min(BPS_DENOMINATOR, Math.max(0, raw));
}

export function assertWeights(weights: ScoreWeights): void {
  assertBps(weights.price, 'weights.price');
  assertBps(weights.eta, 'weights.eta');
  assertBps(weights.reputation, 'weights.reputation');
  const sum = weights.price + weights.eta + weights.reputation;
  if (sum !== BPS_DENOMINATOR) throw new RangeError(`weights must add up to 10000, got ${sum}`);
}

export interface RankInput {
  bid: Bid;
  reputation: Reputation;
}

export interface ScoredBid {
  bid: Bid;
  /** 10_000 for the cheapest bid, lower for the others. */
  priceScore: number;
  /** 10_000 for the fastest bid, lower for the others. */
  etaScore: number;
  reputationScore: number;
  /** Weighted total, 0 to 10_000. Higher wins. */
  score: number;
}

/**
 * Scores bids and returns them best first.
 * Ties go to the lower price, then the earlier bid, then the ENS name in alphabetical order.
 */
export function rankBids(
  entries: readonly RankInput[],
  weights: ScoreWeights = DEFAULT_WEIGHTS,
): ScoredBid[] {
  assertWeights(weights);
  for (const { bid } of entries) {
    if (bid.price <= 0n) throw new RangeError(`bid price must be positive (${bid.carrierName})`);
    if (!Number.isInteger(bid.etaMinutes) || bid.etaMinutes <= 0) {
      throw new RangeError(`bid ETA must be a positive integer (${bid.carrierName})`);
    }
  }
  if (entries.length === 0) return [];

  const minPrice = entries.reduce(
    (min, { bid }) => (bid.price < min ? bid.price : min),
    entries[0]!.bid.price,
  );
  const minEta = Math.min(...entries.map(({ bid }) => bid.etaMinutes));

  const scored = entries.map(({ bid, reputation }): ScoredBid => {
    const priceScore = Number((minPrice * BigInt(BPS_DENOMINATOR)) / bid.price);
    const etaScore = Math.floor((minEta * BPS_DENOMINATOR) / bid.etaMinutes);
    const repScore = reputationScore(reputation);
    const score = Math.floor(
      (weights.price * priceScore + weights.eta * etaScore + weights.reputation * repScore) /
        BPS_DENOMINATOR,
    );
    return { bid, priceScore, etaScore, reputationScore: repScore, score };
  });

  return scored.sort(compareScored);
}

function compareScored(a: ScoredBid, b: ScoredBid): number {
  if (a.score !== b.score) return b.score - a.score;
  if (a.bid.price !== b.bid.price) return a.bid.price < b.bid.price ? -1 : 1;
  if (a.bid.submittedAt !== b.bid.submittedAt) return a.bid.submittedAt - b.bid.submittedAt;
  if (a.bid.carrierName === b.bid.carrierName) return 0;
  return a.bid.carrierName < b.bid.carrierName ? -1 : 1;
}
