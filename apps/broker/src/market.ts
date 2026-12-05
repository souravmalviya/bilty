// The broker's job: take a load, run the auction, let the policy engine decide, then drive the
// escrow through funding, pickup and signed delivery. Every step is published to HCS.
import { randomBytes } from 'node:crypto';
import { verifyTypedData, type Address, type Hex } from 'viem';
import {
  AGENT_DOMAIN,
  counterTarget,
  DEFAULT_WEIGHTS,
  escrowDomain,
  evaluatePolicy,
  findLane,
  formatUsdc,
  jobIdToBytes32,
  laneLabel,
  PICKUP_TYPES,
  POD_TYPES,
  priceBreakdown,
  type Bid,
  type ContainerSize,
  type HcsMessage,
  type JobsMessageType,
  type Load,
  type ShipperPolicy,
} from '@bilty/shared';
import * as chain from './chain.js';
import { config } from './config.js';
import {
  discoverCarriers,
  notifyCarrier,
  recordOutcome,
  requestBid,
  sendCounter,
  wakeCarriers,
  type CarrierEntry,
} from './directory.js';
import { publish, type TopicName } from './hedera.js';
import { maybeBuyHbarPrice } from './inputs.js';
import { finance, flushGas, record } from './ledger.js';
import { counterMessage, explainDecision } from './llm.js';
import { store, type Shipment } from './store.js';

const ACTIVE_LIMIT = 3;
const recentPosts: number[] = [];

export class MarketError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

function newId(): string {
  return `BLT-${randomBytes(4).toString('hex').toUpperCase().slice(0, 6)}`;
}

function containerNumber(): string {
  return `BLTU${String(randomBytes(4).readUInt32BE() % 10_000_000).padStart(7, '0')}`;
}

/** Publishes to an HCS topic and adds the matching line to the shipment timeline. */
async function announce(
  id: string,
  topic: TopicName,
  type: JobsMessageType | 'POLICY' | 'REPUTATION' | 'SUSPEND',
  text: string,
  fields: Record<string, unknown> = {},
  tx?: string,
): Promise<void> {
  const message: HcsMessage = {
    v: 1,
    t: type,
    ts: Date.now(),
    job: id,
    ...fields,
    ...(tx ? { tx } : {}),
  };
  const published = await publish(topic, message);
  store.addEvent(id, {
    type,
    text,
    ...(tx ? { tx } : {}),
    ...(published ? { hcs: { topic: published.topic, sequence: published.sequence } } : {}),
  });
}

export interface NewLoadInput {
  from: string;
  to: string;
  size: ContainerSize;
  maxBudget: bigint;
  pickupInHours?: number;
  containerNo?: string;
  shipperAddress?: Address;
  shipperAccountId?: string;
  receiverAddress?: Address;
  approvalThreshold?: bigint;
  source?: Shipment['source'];
  sourceText?: string;
}

export function createShipment(input: NewLoadInput): Shipment {
  const lane = findLane(input.from, input.to);
  if (!lane) throw new MarketError('Unknown lane. See GET /lanes.');
  const now = Date.now();
  while (recentPosts.length && now - recentPosts[0]! > 3_600_000) recentPosts.shift();
  if (recentPosts.length >= config.MAX_LOADS_PER_HOUR)
    throw new MarketError('Too many loads this hour', 429);
  const active = store.list().filter((s) => ['POSTED', 'BIDDING', 'COUNTER'].includes(s.status));
  if (active.length >= ACTIVE_LIMIT)
    throw new MarketError('Too many auctions running, try again in a minute', 429);

  const shipperAddress = input.shipperAddress ?? config.shipperAccount?.address;
  const receiverAddress = input.receiverAddress ?? config.receiverAccount?.address;
  if (!shipperAddress || !receiverAddress) {
    throw new MarketError(
      'Shipper and receiver addresses are required (demo keys are not configured)',
    );
  }
  const hours = Math.min(72, Math.max(1, input.pickupInHours ?? 2));
  const load: Load = {
    id: newId(),
    from: lane.from,
    to: lane.to,
    size: input.size,
    pickupWindow: { start: now, end: now + hours * 3_600_000 },
    maxBudget: input.maxBudget,
    shipperAccountId: input.shipperAccountId ?? config.SHIPPER_ACCOUNT_ID ?? 'unknown',
    shipperAddress,
    receiverAddress,
    containerNo: input.containerNo ?? containerNumber(),
    createdAt: now,
  };
  const shipperPolicy: ShipperPolicy = {
    minReputationBps: 5_000,
    approvalThreshold: input.approvalThreshold ?? 5_000_000n,
    weights: DEFAULT_WEIGHTS,
  };
  recentPosts.push(now);
  const shipment = store.add({
    id: load.id,
    load,
    laneLabel: laneLabel(lane),
    distanceKm: lane.distanceKm,
    status: 'POSTED',
    shipperPolicy,
    source: input.source ?? 'api',
    ...(input.sourceText ? { sourceText: input.sourceText } : {}),
    auction: { invited: [], bids: [] },
    timeline: [],
  });
  void announce(
    load.id,
    'jobs',
    'LOAD_POSTED',
    `Load posted: ${load.size} container, ${shipment.laneLabel}, budget ${formatUsdc(load.maxBudget)} USDC.`,
    { from: load.from, to: load.to, size: load.size, budget: load.maxBudget.toString() },
  ).then(() => runAuction(load.id).catch((error: Error) => fail(load.id, error)));
  return shipment;
}

function fail(id: string, error: Error): void {
  console.error(`[market] ${id}:`, error.message);
  store.update(id, (s) => {
    s.error = error.message;
  });
  store.addEvent(id, { type: 'ERROR', text: `Problem: ${error.message}` });
}

async function runAuction(id: string): Promise<void> {
  const shipment = store.get(id)!;
  const { load } = shipment;
  const money = await finance();
  // Buy the inputs the broker needs from other agents over x402, when the tier allows it.
  if (money.tier.optionalSpend) void maybeBuyHbarPrice(id);
  const carriers = money.tier.acceptNewLoads ? await discoverCarriers() : [];
  const byName = new Map(carriers.map((c) => [c.ensName, c]));
  const invited = carriers.filter((c) => c.status === 'active' && c.sizes.includes(load.size));
  await wakeCarriers(invited);

  const openedAt = Date.now();
  const closesAt = openedAt + config.AUCTION_WINDOW_MS;
  store.update(id, (s) => {
    s.status = 'BIDDING';
    s.auction.openedAt = openedAt;
    s.auction.closesAt = closesAt;
    s.auction.invited = invited.map((c) => c.ensName);
  });
  await announce(
    id,
    'jobs',
    'AUCTION_OPEN',
    `Auction open for ${Math.round(config.AUCTION_WINDOW_MS / 1000)}s. Invited ${invited.length} carriers found via ${carriers[0]?.source === 'ens' ? 'ENS' : 'the carrier directory'}.`,
    { invited: invited.map((c) => c.ensName), closes: closesAt },
  );

  await Promise.all(
    invited.map(async (carrier) => {
      const result = await requestBid(carrier, load, config.AUCTION_WINDOW_MS);
      if (!result.ok) {
        store.addEvent(id, { type: 'BID_REJECTED', text: `${carrier.ensName}: ${result.reason}` });
        return;
      }
      store.update(id, (s) => {
        s.auction.bids.push({
          carrierName: carrier.ensName,
          address: carrier.address,
          price: result.price,
          etaMinutes: result.etaMinutes,
          expiresAt: result.expiresAt,
          submittedAt: Date.now(),
          signature: result.signature,
        });
      });
      await announce(
        id,
        'jobs',
        'BID',
        `${carrier.ensName} bid ${formatUsdc(result.price)} USDC, ETA ${result.etaMinutes} min. Signature matches its ${carrier.source === 'ens' ? 'ENS address record' : 'registered address'}.`,
        { carrier: carrier.ensName, price: result.price.toString(), eta: result.etaMinutes },
      );
    }),
  );
  // Every invited carrier has answered or timed out, so bidding can close now.
  store.update(id, (s) => {
    s.auction.closesAt = Math.min(closesAt, Date.now());
  });

  await counterRound(id, byName, money.tier.useLlm);
  await decide(id, byName);
}

async function counterRound(
  id: string,
  carriers: Map<string, CarrierEntry>,
  useLlm: boolean,
): Promise<void> {
  const shipment = store.get(id)!;
  const bids = shipment.auction.bids;
  if (bids.length < 2) return;
  // Median minus 5%, rounded down to the cent.
  const target = (counterTarget(bids.map((b) => b.price)) / 10_000n) * 10_000n;
  const above = bids.filter((b) => b.price > target);
  if (above.length === 0) return;

  const message = await counterMessage(target, shipment.laneLabel, useLlm, id);
  store.update(id, (s) => {
    s.status = 'COUNTER';
    s.auction.counter = {
      target,
      message: message.text,
      writtenBy: message.writtenBy,
      sentTo: above.map((b) => b.carrierName),
      replies: [],
    };
  });
  await announce(
    id,
    'jobs',
    'COUNTER',
    `Counter-offer at ${formatUsdc(target)} USDC (median minus 5%) sent to ${above.length} carriers.`,
    { target: target.toString(), to: above.map((b) => b.carrierName) },
  );

  await Promise.all(
    above.map(async (bid) => {
      const carrier = carriers.get(bid.carrierName);
      if (!carrier) return;
      const reply = await sendCounter(
        carrier,
        shipment.load,
        target,
        message.text,
        config.COUNTER_WINDOW_MS,
      );
      if (!reply) return;
      store.update(id, (s) => {
        s.auction.counter?.replies.push({
          carrierName: bid.carrierName,
          accept: reply.accept,
          price: reply.price,
        });
        if (reply.accept) {
          const own = s.auction.bids.find((b) => b.carrierName === bid.carrierName);
          if (own) {
            own.price = reply.price;
            own.countered = true;
            own.expiresAt = reply.expiresAt;
            own.signature = reply.signature;
            own.submittedAt = Date.now();
          }
        }
      });
      await announce(
        id,
        'jobs',
        'COUNTER_REPLY',
        `${bid.carrierName} ${reply.accept ? `accepted ${formatUsdc(reply.price)} USDC` : 'kept its bid'}.`,
        { carrier: bid.carrierName, accept: reply.accept, price: reply.price.toString() },
      );
    }),
  );
}

async function decide(id: string, carriers: Map<string, CarrierEntry>): Promise<void> {
  const shipment = store.get(id)!;
  const money = await finance();
  const bids: Bid[] = shipment.auction.bids.map((b) => ({
    loadId: shipment.load.id,
    carrierName: b.carrierName,
    price: b.price,
    etaMinutes: b.etaMinutes,
    expiresAt: b.expiresAt,
    submittedAt: b.submittedAt,
    signature: b.signature,
  }));
  const result = evaluatePolicy({
    load: shipment.load,
    bids,
    carriers,
    shipperPolicy: shipment.shipperPolicy,
    brokerState: { feeBps: money.tier.feeBps, paused: !money.tier.acceptNewLoads },
    now: Date.now(),
  });
  const explanation = await explainDecision(result, money.tier.useLlm, id);
  store.update(id, (s) => {
    s.decision = {
      result,
      feeBps: money.tier.feeBps,
      explanation: explanation.text,
      explainedBy: explanation.writtenBy,
      decidedAt: Date.now(),
    };
    s.status =
      result.decision === 'award'
        ? 'AWARDING'
        : result.decision === 'needs_approval'
          ? 'NEEDS_APPROVAL'
          : 'REJECTED';
  });
  await announce(
    id,
    'decisions',
    'POLICY',
    `Policy decision: ${result.decision.replace('_', ' ')}. ${explanation.text}`,
    {
      decision: result.decision,
      winner: result.winner?.carrierName ?? null,
      price: result.winner?.price.toString() ?? null,
      fee: result.winner?.fee.toString() ?? null,
      feeBps: money.tier.feeBps,
      codes: result.reasons.map((r) => r.code),
      note: explanation.text.slice(0, 400),
    },
  );

  if (result.decision === 'reject') {
    await announce(
      id,
      'jobs',
      'REJECTED',
      `No award: ${result.reasons.at(-1)?.detail ?? 'no eligible bids'}`,
      {
        codes: result.reasons.map((r) => r.code),
      },
    );
    return;
  }
  if (result.decision === 'award') await award(id, carriers);
}

async function award(id: string, carriers?: Map<string, CarrierEntry>): Promise<void> {
  const shipment = store.get(id)!;
  const winner = shipment.decision?.result.winner;
  if (!winner) throw new MarketError('Nothing to award');
  // AWARDED only once the escrow job exists on-chain; until then the shipper cannot fund it.
  store.update(id, (s) => {
    s.status = 'AWARDING';
  });
  const bid = shipment.auction.bids.find((b) => b.carrierName === winner.carrierName)!;
  const feeBps = shipment.decision!.feeBps;
  const breakdown = priceBreakdown(winner.price, feeBps);
  const jobIdHex = jobIdToBytes32(id);
  const pickupDeadline = Math.floor(shipment.load.pickupWindow.end / 1000);

  const tx = await chain.createJob({
    jobIdHex,
    shipper: shipment.load.shipperAddress,
    carrier: bid.address as Address,
    receiver: shipment.load.receiverAddress,
    amount: winner.price,
    fee: winner.fee,
    pickupDeadline,
  });
  store.update(id, (s) => {
    s.status = 'AWARDED';
    s.job = {
      jobIdHex,
      carrierName: winner.carrierName,
      carrierAddress: bid.address,
      price: winner.price,
      fee: winner.fee,
      total: winner.total,
      pickup: breakdown.pickup,
      delivery: breakdown.delivery,
      feeBps,
      pickupDeadline,
      containerNo: s.load.containerNo ?? containerNumber(),
      awardedAt: Date.now(),
      shipperExternal:
        !config.isOwnWallet(s.load.shipperAddress) && !config.isOwnWallet(s.load.shipperAccountId),
      txs: { create: tx },
    };
  });
  await announce(
    id,
    'jobs',
    'AWARD',
    `Awarded to ${winner.carrierName}. Escrow job created on Hedera: shipper funds ${formatUsdc(winner.total)} USDC.`,
    { carrier: winner.carrierName, price: winner.price.toString(), fee: winner.fee.toString() },
    tx,
  );
  const carrier =
    carriers?.get(winner.carrierName) ??
    (await discoverCarriers()).find((c) => c.ensName === winner.carrierName);
  if (carrier) {
    notifyCarrier(carrier, '/awards', {
      jobId: id,
      load: shipment.load,
      price: winner.price.toString(),
    });
  }
}

export async function approve(id: string): Promise<Shipment> {
  const shipment = store.get(id);
  if (!shipment) throw new MarketError('Unknown load', 404);
  if (shipment.status !== 'NEEDS_APPROVAL') throw new MarketError(`Load is ${shipment.status}`);
  await announce(id, 'jobs', 'APPROVAL', 'Shipper approved the award.');
  await award(id);
  return store.get(id)!;
}

function requireJob(
  id: string,
  status: Shipment['status'],
): Shipment & { job: NonNullable<Shipment['job']> } {
  const shipment = store.get(id);
  if (!shipment?.job) throw new MarketError('Unknown job', 404);
  if (shipment.status !== status)
    throw new MarketError(`Job is ${shipment.status}, expected ${status}`);
  return shipment as Shipment & { job: NonNullable<Shipment['job']> };
}

async function markFunded(id: string, tx: string): Promise<void> {
  store.update(id, (s) => {
    s.status = 'FUNDED';
    s.job!.fundedAt = Date.now();
    s.job!.txs.fund = tx;
  });
  const shipment = store.get(id)!;
  await announce(
    id,
    'jobs',
    'FUNDED',
    `Shipper locked ${formatUsdc(shipment.job!.total)} USDC in escrow.`,
    {
      total: shipment.job!.total.toString(),
    },
    tx,
  );
  const carrier = (await discoverCarriers()).find((c) => c.ensName === shipment.job!.carrierName);
  if (carrier)
    notifyCarrier(carrier, '/funded', { jobId: id, containerNo: shipment.job!.containerNo });
}

/** Demo shipper funds the job with the demo key (approve + fund). */
export async function fundWithDemoShipper(id: string): Promise<Shipment> {
  if (!config.DEMO_MODE) throw new MarketError('Demo funding is off', 403);
  const shipment = requireJob(id, 'AWARDED');
  if (
    config.shipperAccount &&
    shipment.load.shipperAddress.toLowerCase() !== config.shipperAccount.address.toLowerCase()
  ) {
    throw new MarketError('This load belongs to another shipper; fund it from that wallet');
  }
  const tx = await chain.demoFund(shipment.job.jobIdHex, shipment.job.total);
  await markFunded(id, tx);
  return store.get(id)!;
}

/** A shipper funded from its own wallet (for example MetaMask). Checked on-chain. */
export async function confirmFunded(id: string, tx: string): Promise<Shipment> {
  const shipment = requireJob(id, 'AWARDED');
  const onchain = await chain.escrowStatus(shipment.job.jobIdHex);
  if (onchain !== 'Funded') throw new MarketError(`Escrow shows ${onchain}, not Funded`);
  await markFunded(id, tx);
  return store.get(id)!;
}

export async function pickup(
  id: string,
  body: { carrierName: string; containerNo: string; pickedUpAt: number; signature: Hex },
): Promise<Shipment> {
  const shipment = requireJob(id, 'FUNDED');
  const valid = await verifyTypedData({
    address: shipment.job.carrierAddress as Address,
    domain: AGENT_DOMAIN,
    types: PICKUP_TYPES,
    primaryType: 'Pickup',
    message: {
      jobId: id,
      carrierName: body.carrierName,
      containerNo: body.containerNo,
      pickedUpAt: BigInt(body.pickedUpAt),
    },
    signature: body.signature,
  });
  if (!valid || body.carrierName !== shipment.job.carrierName) {
    throw new MarketError('Pickup must be signed by the awarded carrier', 401);
  }
  const tx = await chain.confirmPickup(shipment.job.jobIdHex);
  const onTime =
    body.pickedUpAt - (shipment.job.fundedAt ?? body.pickedUpAt) <= config.ON_TIME_WINDOW_MS;
  store.update(id, (s) => {
    s.status = 'PICKED_UP';
    s.job!.pickedUpAt = body.pickedUpAt;
    s.job!.onTime = onTime;
    s.job!.txs.pickup = tx;
  });
  await announce(
    id,
    'jobs',
    'PICKUP',
    `Container ${body.containerNo} picked up${onTime ? '' : ' late'}. Escrow paid ${formatUsdc(shipment.job.pickup)} USDC (30%) to ${shipment.job.carrierName}.`,
    { carrier: shipment.job.carrierName, paid: shipment.job.pickup.toString(), onTime },
    tx,
  );
  return store.get(id)!;
}

export async function proofOfDelivery(
  id: string,
  body: { containerNo: string; deliveredAt: number; signature: Hex },
): Promise<Shipment> {
  const shipment = requireJob(id, 'PICKED_UP');
  const valid = await verifyTypedData({
    address: shipment.load.receiverAddress,
    domain: escrowDomain(chain.escrowAddress()),
    types: POD_TYPES,
    primaryType: 'ProofOfDelivery',
    message: {
      jobId: shipment.job.jobIdHex,
      containerNo: body.containerNo,
      deliveredAt: BigInt(body.deliveredAt),
    },
    signature: body.signature,
  });
  if (!valid) throw new MarketError('Proof of delivery must be signed by the receiver', 401);

  const tx = await chain.confirmDelivery({
    jobIdHex: shipment.job.jobIdHex,
    containerNo: body.containerNo,
    deliveredAt: body.deliveredAt,
    signature: body.signature,
  });
  store.update(id, (s) => {
    s.status = 'PAID';
    s.job!.deliveredAt = body.deliveredAt * 1000;
    s.job!.txs.delivery = tx;
  });
  await announce(id, 'jobs', 'POD', `Receiver signed proof of delivery for ${body.containerNo}.`, {
    container: body.containerNo,
  });
  await announce(
    id,
    'jobs',
    'PAID',
    `Escrow paid ${formatUsdc(shipment.job.delivery)} USDC to ${shipment.job.carrierName} and the ${formatUsdc(shipment.job.fee)} USDC fee to the broker.`,
    { carrierPaid: shipment.job.delivery.toString(), fee: shipment.job.fee.toString() },
    tx,
  );
  await record({
    type: 'REV',
    kind: 'broker_fee',
    amount: shipment.job.fee,
    asset: 'USDC',
    counterparty: shipment.load.shipperAccountId,
    external: shipment.job.shipperExternal,
    tx,
    jobId: id,
  });

  const outcome = await recordOutcome(shipment.job.carrierName, {
    onTime: shipment.job.onTime ?? true,
    disputed: false,
  });
  await announce(
    id,
    'decisions',
    'REPUTATION',
    `${shipment.job.carrierName} reputation now ${outcome.reputation.jobs} ${outcome.reputation.jobs === 1 ? 'job' : 'jobs'}, ${(outcome.reputation.onTimeBps / 100).toFixed(1)}% on time.`,
    { carrier: shipment.job.carrierName, rep: outcome.reputation },
    outcome.tx,
  );
  if (outcome.suspended) {
    await announce(
      id,
      'decisions',
      'SUSPEND',
      `${shipment.job.carrierName} suspended: reputation below ${config.SUSPEND_BELOW_BPS / 100}%. It will be skipped in the next auction.`,
      { carrier: shipment.job.carrierName },
    );
  }
  void flushGas();
  return store.get(id)!;
}

/** Demo receiver signs proof of delivery with the demo key, then submits it. */
export async function deliverWithDemoReceiver(id: string): Promise<Shipment> {
  if (!config.DEMO_MODE) throw new MarketError('Demo receiver is off', 403);
  const shipment = requireJob(id, 'PICKED_UP');
  const deliveredAt = Math.floor(Date.now() / 1000);
  const signature = await chain.demoSignPod({
    jobIdHex: shipment.job.jobIdHex,
    containerNo: shipment.job.containerNo,
    deliveredAt,
  });
  return proofOfDelivery(id, { containerNo: shipment.job.containerNo, deliveredAt, signature });
}

export async function refundJob(id: string): Promise<Shipment> {
  const shipment = requireJob(id, 'FUNDED');
  if (Date.now() / 1000 <= shipment.job.pickupDeadline)
    throw new MarketError('Pickup deadline has not passed');
  const tx = await chain.refund(shipment.job.jobIdHex);
  store.update(id, (s) => {
    s.status = 'REFUNDED';
    s.job!.txs.refund = tx;
  });
  await announce(
    id,
    'jobs',
    'REFUND',
    `No pickup before the deadline. ${formatUsdc(shipment.job.total)} USDC returned to the shipper.`,
    {},
    tx,
  );
  return store.get(id)!;
}
