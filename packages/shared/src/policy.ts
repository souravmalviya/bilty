// Policy engine: the deterministic rules (R1 to R8 in specs/DESIGN.md) that decide who wins a load
// and whether a human must approve it. It is a pure function: same input, same decision.
// The LLM never decides here. It only explains the result afterwards, using the reasons below.
import { rankBids, reputationScore, type ScoredBid } from './auction.js';
import { assertBps, brokerFee, formatUsdc } from './money.js';
import type {
  Bid,
  BrokerState,
  CarrierProfile,
  Load,
  ShipperPolicy,
  UnixMs,
  UsdcMinor,
} from './types.js';

export type PolicyDecision = 'award' | 'needs_approval' | 'reject';

export type PolicyRule = 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8';

export type ReasonCode =
  | 'BROKER_PAUSED'
  | 'NO_BIDS'
  | 'INVALID_BID'
  | 'WRONG_LOAD'
  | 'SUPERSEDED'
  | 'UNKNOWN_CARRIER'
  | 'BID_EXPIRED'
  | 'CARRIER_SUSPENDED'
  | 'WRONG_SIZE'
  | 'BELOW_MIN_REPUTATION'
  | 'USDC_NOT_ASSOCIATED'
  | 'OVER_BUDGET'
  | 'NO_ELIGIBLE_BIDS'
  | 'WINNER'
  | 'HUMAN_APPROVAL_REQUIRED'
  | 'AWARDED';

export interface PolicyReason {
  rule: PolicyRule;
  code: ReasonCode;
  /** Set when the reason is about one carrier's bid. */
  carrierName?: string;
  detail: string;
}

export interface PolicyInput {
  load: Load;
  /** Final bids after the counter round. Signatures are already checked against ENS. */
  bids: readonly Bid[];
  /** Carrier profiles from ENS and the mirror node, keyed by ENS name. */
  carriers: ReadonlyMap<string, CarrierProfile>;
  shipperPolicy: ShipperPolicy;
  brokerState: BrokerState;
  now: UnixMs;
}

export interface PolicyWinner {
  carrierName: string;
  price: UsdcMinor;
  fee: UsdcMinor;
  /** Price plus fee: what the shipper funds. */
  total: UsdcMinor;
  score: number;
}

export interface PolicyResult {
  decision: PolicyDecision;
  winner?: PolicyWinner;
  /** Eligible bids, best first. Empty when the load is rejected. */
  ranking: ScoredBid[];
  /** Every rule that fired, in order. Used for the HCS decisions topic and the LLM explanation. */
  reasons: PolicyReason[];
}

export function evaluatePolicy(input: PolicyInput): PolicyResult {
  const { load, bids, carriers, shipperPolicy, brokerState, now } = input;
  assertBps(brokerState.feeBps, 'feeBps');
  assertBps(shipperPolicy.minReputationBps, 'minReputationBps');
  const reasons: PolicyReason[] = [];

  // R1: a paused broker takes no new work.
  if (brokerState.paused) {
    reasons.push({
      rule: 'R1',
      code: 'BROKER_PAUSED',
      detail: 'The broker is paused because its runway is too low.',
    });
    return { decision: 'reject', ranking: [], reasons };
  }

  // R2: nothing to choose from.
  if (bids.length === 0) {
    reasons.push({ rule: 'R2', code: 'NO_BIDS', detail: 'No carrier placed a bid.' });
    return { decision: 'reject', ranking: [], reasons };
  }

  // R3: drop bids that are invalid or come from carriers that cannot take this load.
  const afterR3: { bid: Bid; carrier: CarrierProfile }[] = [];
  for (const bid of latestBidPerCarrier(bids, reasons)) {
    const carrier = carriers.get(bid.carrierName);
    const problem = checkBid(bid, carrier, load, shipperPolicy, now);
    if (problem) {
      reasons.push({ rule: 'R3', carrierName: bid.carrierName, ...problem });
      continue;
    }
    // checkBid reports UNKNOWN_CARRIER when the carrier is missing, so it is defined here.
    afterR3.push({ bid, carrier: carrier! });
  }

  // R4: drop bids the shipper cannot afford once the broker fee is added.
  const eligible = afterR3.filter(({ bid }) => {
    const total = bid.price + brokerFee(bid.price, brokerState.feeBps);
    if (total <= load.maxBudget) return true;
    reasons.push({
      rule: 'R4',
      code: 'OVER_BUDGET',
      carrierName: bid.carrierName,
      detail: `Total ${formatUsdc(total)} USDC with fee is over the ${formatUsdc(load.maxBudget)} USDC budget.`,
    });
    return false;
  });

  // R5: every bid was dropped.
  if (eligible.length === 0) {
    reasons.push({
      rule: 'R5',
      code: 'NO_ELIGIBLE_BIDS',
      detail: 'No bid passed the checks.',
    });
    return { decision: 'reject', ranking: [], reasons };
  }

  // R6: the highest score wins.
  const ranking = rankBids(
    eligible.map(({ bid, carrier }) => ({ bid, reputation: carrier.reputation })),
    shipperPolicy.weights,
  );
  const best = ranking[0]!;
  const fee = brokerFee(best.bid.price, brokerState.feeBps);
  const winner: PolicyWinner = {
    carrierName: best.bid.carrierName,
    price: best.bid.price,
    fee,
    total: best.bid.price + fee,
    score: best.score,
  };
  reasons.push({
    rule: 'R6',
    code: 'WINNER',
    carrierName: winner.carrierName,
    detail:
      `Highest score ${best.score} of ${ranking.length} eligible bids ` +
      `(price ${best.priceScore}, ETA ${best.etaScore}, reputation ${best.reputationScore}).`,
  });

  // R7: large jobs wait for the shipper to approve.
  if (winner.total >= shipperPolicy.approvalThreshold) {
    reasons.push({
      rule: 'R7',
      code: 'HUMAN_APPROVAL_REQUIRED',
      detail: `Total ${formatUsdc(winner.total)} USDC is at or above the ${formatUsdc(shipperPolicy.approvalThreshold)} USDC approval threshold.`,
    });
    return { decision: 'needs_approval', winner, ranking, reasons };
  }

  // R8: award.
  reasons.push({
    rule: 'R8',
    code: 'AWARDED',
    carrierName: winner.carrierName,
    detail: `Awarded at ${formatUsdc(winner.price)} USDC plus ${formatUsdc(winner.fee)} USDC broker fee.`,
  });
  return { decision: 'award', winner, ranking, reasons };
}

/** Keeps each carrier's most recent bid (a counter reply replaces the first bid). */
function latestBidPerCarrier(bids: readonly Bid[], reasons: PolicyReason[]): Bid[] {
  const latest = new Map<string, Bid>();
  for (const bid of bids) {
    const previous = latest.get(bid.carrierName);
    if (previous && previous.submittedAt > bid.submittedAt) {
      reasons.push(superseded(bid));
      continue;
    }
    if (previous) reasons.push(superseded(previous));
    latest.set(bid.carrierName, bid);
  }
  return [...latest.values()];
}

function superseded(bid: Bid): PolicyReason {
  return {
    rule: 'R3',
    code: 'SUPERSEDED',
    carrierName: bid.carrierName,
    detail: 'Replaced by a newer bid from the same carrier.',
  };
}

function checkBid(
  bid: Bid,
  carrier: CarrierProfile | undefined,
  load: Load,
  policy: ShipperPolicy,
  now: UnixMs,
): { code: ReasonCode; detail: string } | null {
  if (bid.price <= 0n || !Number.isInteger(bid.etaMinutes) || bid.etaMinutes <= 0) {
    return { code: 'INVALID_BID', detail: 'Price and ETA must be positive.' };
  }
  if (bid.loadId !== load.id) {
    return { code: 'WRONG_LOAD', detail: `Bid is for load ${bid.loadId}, not ${load.id}.` };
  }
  if (!carrier) return { code: 'UNKNOWN_CARRIER', detail: 'Carrier not found in ENS.' };
  if (bid.expiresAt <= now) return { code: 'BID_EXPIRED', detail: 'Bid expired.' };
  if (carrier.status !== 'active') {
    return { code: 'CARRIER_SUSPENDED', detail: `Carrier status is ${carrier.status}.` };
  }
  if (!carrier.sizes.includes(load.size)) {
    return { code: 'WRONG_SIZE', detail: `Carrier does not haul ${load.size} containers.` };
  }
  const repScore = reputationScore(carrier.reputation);
  if (repScore < policy.minReputationBps) {
    return {
      code: 'BELOW_MIN_REPUTATION',
      detail: `Reputation ${repScore} is below the minimum ${policy.minReputationBps}.`,
    };
  }
  if (!carrier.usdcAssociated) {
    return {
      code: 'USDC_NOT_ASSOCIATED',
      detail: 'Carrier account cannot receive USDC on Hedera yet.',
    };
  }
  return null;
}
