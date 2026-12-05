// Finding carriers and talking to them. In ENS mode (the live demo) carriers are discovered from
// the fleet subtree under the ENS parent name; in local mode from the carriers service listing.
// Every bid and counter reply must be signed by the carrier's registered address.
import { verifyTypedData, type Address, type Hex } from 'viem';
import {
  AGENT_DOMAIN,
  BID_TYPES,
  COUNTER_REPLY_TYPES,
  reputationScore,
  toJson,
  type CarrierProfile,
  type CarrierStatus,
  type ContainerSize,
  type Load,
  type Reputation,
} from '@bilty/shared';
import { config } from './config.js';
import * as ens from './ens.js';
import { canReceiveUsdc } from './hedera.js';

export interface CarrierEntry extends CarrierProfile {
  /** Base URL of the carrier agent (ENS `agent-endpoint[a2a]` record in ENS mode). */
  endpoint: string;
  description?: string;
  source: 'ens' | 'local';
  /** The ENS text records read live (ENS mode only). */
  records?: Record<string, string>;
}

export const DEFAULT_REPUTATION: Reputation = { jobs: 0, onTimeBps: 8_000, disputes: 0 };

const localReputation = new Map<string, Reputation>();
const localStatus = new Map<string, CarrierStatus>();
const usdcCache = new Map<string, { at: number; ok: boolean }>();

export async function usdcReady(account: string): Promise<boolean> {
  if (config.PREVIEW_MODE) return true;
  const hit = usdcCache.get(account);
  if (hit && Date.now() - hit.at < 300_000) return hit.ok;
  const ok = await canReceiveUsdc(account).catch(() => false);
  usdcCache.set(account, { at: Date.now(), ok });
  return ok;
}

interface LocalListing {
  ensName: string;
  address: Address;
  endpoint: string;
  sizes: ContainerSize[];
  description?: string;
  hederaAccountId?: string;
}

export async function discoverCarriers(): Promise<CarrierEntry[]> {
  if (config.DIRECTORY_MODE === 'ens') return ens.discoverCarriers();
  const response = await fetch(config.CARRIERS_DIRECTORY_URL, {
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) throw new Error(`Carrier directory returned ${response.status}`);
  const listings = (await response.json()) as LocalListing[];
  return Promise.all(
    listings.map(async (l) => ({
      ...l,
      status: localStatus.get(l.ensName) ?? 'active',
      reputation: localReputation.get(l.ensName) ?? DEFAULT_REPUTATION,
      usdcAssociated: await usdcReady(l.hederaAccountId ?? l.address),
      source: 'local' as const,
    })),
  );
}

/** Updates a carrier's track record after a job and suspends it if it falls below the threshold. */
export async function recordOutcome(
  carrierName: string,
  outcome: { onTime: boolean; disputed: boolean },
): Promise<{ reputation: Reputation; suspended: boolean; tx?: string }> {
  const current =
    config.DIRECTORY_MODE === 'ens'
      ? ((await ens.readReputation(carrierName)) ?? DEFAULT_REPUTATION)
      : (localReputation.get(carrierName) ?? DEFAULT_REPUTATION);
  const onTimeJobs =
    Math.round((current.onTimeBps * current.jobs) / 10_000) + (outcome.onTime ? 1 : 0);
  const jobs = current.jobs + 1;
  const reputation: Reputation = {
    jobs,
    onTimeBps: Math.round((onTimeJobs * 10_000) / jobs),
    disputes: current.disputes + (outcome.disputed ? 1 : 0),
  };
  const suspended = jobs >= 2 && reputationScore(reputation) < config.SUSPEND_BELOW_BPS;

  if (config.DIRECTORY_MODE === 'ens') {
    const tx = await ens.writeCarrierRecords(carrierName, {
      reputation,
      ...(suspended ? { status: 'suspended' as const } : {}),
    });
    return { reputation, suspended, ...(tx ? { tx } : {}) };
  }
  localReputation.set(carrierName, reputation);
  if (suspended) localStatus.set(carrierName, 'suspended');
  return { reputation, suspended };
}

async function post(url: string, body: unknown, timeoutMs: number): Promise<unknown> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: toJson(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return response.json();
}

export type BidResult =
  | {
      ok: true;
      price: bigint;
      etaMinutes: number;
      expiresAt: number;
      signature: Hex;
    }
  | { ok: false; reason: string };

/** Asks a carrier for a bid and checks that it is signed by the carrier's registered address. */
export async function requestBid(
  carrier: CarrierEntry,
  load: Load,
  timeoutMs: number,
): Promise<BidResult> {
  try {
    const body = (await post(
      `${carrier.endpoint}/loads`,
      { load, broker: config.PUBLIC_BROKER_URL, replyBy: Date.now() + timeoutMs },
      timeoutMs,
    )) as {
      bid?: {
        loadId: string;
        carrierName: string;
        price: string;
        etaMinutes: number;
        expiresAt: number;
      };
      signature?: Hex;
      decline?: string;
    };
    if (!body.bid || !body.signature) return { ok: false, reason: body.decline ?? 'No bid' };
    const { bid, signature } = body;
    if (bid.loadId !== load.id || bid.carrierName !== carrier.ensName) {
      return { ok: false, reason: 'Bid is for a different load or carrier' };
    }
    const valid = await verifyTypedData({
      address: carrier.address,
      domain: AGENT_DOMAIN,
      types: BID_TYPES,
      primaryType: 'Bid',
      message: {
        loadId: bid.loadId,
        carrierName: bid.carrierName,
        price: BigInt(bid.price),
        etaMinutes: bid.etaMinutes,
        expiresAt: BigInt(bid.expiresAt),
      },
      signature,
    });
    if (!valid) return { ok: false, reason: 'Signature does not match the carrier ENS address' };
    return {
      ok: true,
      price: BigInt(bid.price),
      etaMinutes: bid.etaMinutes,
      expiresAt: bid.expiresAt,
      signature,
    };
  } catch (error) {
    return { ok: false, reason: (error as Error).message };
  }
}

export interface CounterReply {
  accept: boolean;
  price: bigint;
  expiresAt: number;
  signature: Hex;
}

export async function sendCounter(
  carrier: CarrierEntry,
  load: Load,
  target: bigint,
  message: string,
  timeoutMs: number,
): Promise<CounterReply | null> {
  try {
    const body = (await post(
      `${carrier.endpoint}/counter`,
      { loadId: load.id, load, target: target.toString(), message },
      timeoutMs,
    )) as {
      reply?: {
        loadId: string;
        carrierName: string;
        accept: boolean;
        price: string;
        expiresAt: number;
      };
      signature?: Hex;
    };
    if (!body.reply || !body.signature) return null;
    const { reply, signature } = body;
    if (reply.loadId !== load.id || reply.carrierName !== carrier.ensName) return null;
    const valid = await verifyTypedData({
      address: carrier.address,
      domain: AGENT_DOMAIN,
      types: COUNTER_REPLY_TYPES,
      primaryType: 'CounterReply',
      message: {
        loadId: reply.loadId,
        carrierName: reply.carrierName,
        accept: reply.accept,
        price: BigInt(reply.price),
        expiresAt: BigInt(reply.expiresAt),
      },
      signature,
    });
    if (!valid) return null;
    return {
      accept: reply.accept,
      price: BigInt(reply.price),
      expiresAt: reply.expiresAt,
      signature,
    };
  } catch {
    return null;
  }
}

/**
 * Free hosting puts idle services to sleep. Before bidding opens, call each carrier host once so a
 * cold start (up to about a minute) does not eat the bid window.
 */
export async function wakeCarriers(carriers: Pick<CarrierEntry, 'endpoint'>[]): Promise<void> {
  const origins = new Set<string>();
  for (const c of carriers) {
    try {
      origins.add(new URL(c.endpoint).origin);
    } catch {
      // An unparseable endpoint is skipped here and rejected when the bid request fails.
    }
  }
  await Promise.all(
    [...origins].map((origin) =>
      fetch(`${origin}/health`, { signal: AbortSignal.timeout(75_000) }).catch(() => null),
    ),
  );
}

/** Fire-and-forget notice to a carrier agent (award, funding). */
export function notifyCarrier(
  carrier: Pick<CarrierEntry, 'endpoint'>,
  path: string,
  body: unknown,
): void {
  post(
    `${carrier.endpoint}${path}`,
    { ...(body as object), broker: config.PUBLIC_BROKER_URL },
    10_000,
  ).catch((error: Error) => console.error(`[carriers] notify ${path} failed:`, error.message));
}
