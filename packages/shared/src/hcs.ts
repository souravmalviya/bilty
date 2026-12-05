// Message format for Bilty's three public HCS topics (jobs, ledger, decisions).
// Compact JSON, at most 1024 bytes so every message fits in one HCS chunk.
// Amounts are written as strings of minor units so no precision is lost.
import type { LedgerEntry } from './types.js';

export const HCS_MAX_BYTES = 1024;

export type JobsMessageType =
  | 'LOAD_POSTED'
  | 'AUCTION_OPEN'
  | 'BID'
  | 'COUNTER'
  | 'COUNTER_REPLY'
  | 'AWARD'
  | 'APPROVAL'
  | 'REJECTED'
  | 'FUNDED'
  | 'PICKUP'
  | 'POD'
  | 'PAID'
  | 'REFUND'
  | 'DISPUTE';

export type LedgerMessageType = 'REV' | 'COST';

export type DecisionsMessageType = 'POLICY' | 'PRICING' | 'TREASURY' | 'SUSPEND' | 'REPUTATION';

export interface HcsMessage {
  v: 1;
  t: JobsMessageType | LedgerMessageType | DecisionsMessageType;
  ts: number;
  job?: string;
  [field: string]: unknown;
}

/** JSON.stringify that writes bigints as decimal strings. */
export function toJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => (typeof v === 'bigint' ? v.toString() : v));
}

/** Encodes a message, dropping the optional `note` if needed to fit in one HCS chunk. */
export function encodeHcs(message: HcsMessage): string {
  let text = toJson(message);
  if (Buffer.byteLength(text) > HCS_MAX_BYTES && 'note' in message) {
    const { note: _note, ...rest } = message;
    text = toJson(rest);
  }
  if (Buffer.byteLength(text) > HCS_MAX_BYTES) {
    throw new Error(
      `HCS message ${message.t} is ${Buffer.byteLength(text)} bytes, over ${HCS_MAX_BYTES}`,
    );
  }
  return text;
}

/** Decodes a mirror node message (base64). Returns null for anything that is not a Bilty message. */
export function decodeHcs(base64: string): HcsMessage | null {
  try {
    const parsed = JSON.parse(
      Buffer.from(base64, 'base64').toString('utf8'),
    ) as Partial<HcsMessage>;
    return parsed.v === 1 && typeof parsed.t === 'string' && typeof parsed.ts === 'number'
      ? (parsed as HcsMessage)
      : null;
  } catch {
    return null;
  }
}

export function ledgerEntryToHcs(entry: LedgerEntry): HcsMessage {
  return {
    v: 1,
    t: entry.type,
    ts: entry.ts,
    ...(entry.jobId ? { job: entry.jobId } : {}),
    kind: entry.kind,
    amount: entry.amount.toString(),
    asset: entry.asset,
    cp: entry.counterparty,
    ext: entry.external,
    tx: entry.tx,
    ...(entry.note ? { note: entry.note } : {}),
  };
}

export function ledgerEntryFromHcs(message: HcsMessage): LedgerEntry | null {
  if (message.t !== 'REV' && message.t !== 'COST') return null;
  try {
    return {
      type: message.t,
      kind: message['kind'] as LedgerEntry['kind'],
      amount: BigInt(String(message['amount'])),
      asset: message['asset'] === 'HBAR' ? 'HBAR' : 'USDC',
      counterparty: String(message['cp'] ?? ''),
      external: message['ext'] === true,
      tx: typeof message['tx'] === 'string' ? message['tx'] : null,
      ...(message.job ? { jobId: message.job } : {}),
      ...(typeof message['note'] === 'string' ? { note: message['note'] } : {}),
      ts: message.ts,
    };
  } catch {
    return null;
  }
}
