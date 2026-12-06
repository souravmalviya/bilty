// In-memory state of every shipment (load, auction, decision and job) plus a change feed for
// the dashboard. Hedera (HCS topics and the escrow contract) is the public record; this is a cache.
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { toJson } from '@bilty/shared';
import type {
  ContainerSize,
  JobStatus,
  Load,
  PolicyResult,
  ShipperPolicy,
  UnixMs,
  UsdcMinor,
} from '@bilty/shared';

export interface BidView {
  carrierName: string;
  address: string;
  price: UsdcMinor;
  etaMinutes: number;
  expiresAt: UnixMs;
  submittedAt: UnixMs;
  signature: `0x${string}`;
  /** Set when the carrier accepted the counter-offer. */
  countered?: boolean;
}

export interface CounterRound {
  target: UsdcMinor;
  message: string;
  writtenBy: 'llm' | 'template';
  sentTo: string[];
  replies: { carrierName: string; accept: boolean; price: UsdcMinor }[];
}

export interface TimelineEvent {
  type: string;
  ts: UnixMs;
  text: string;
  /** Hedera transaction id or EVM transaction hash, linked to HashScan in the UI. */
  tx?: string;
  /** HCS topic and sequence number of the matching public message. */
  hcs?: { topic: string; sequence: number | null };
}

export interface JobRecord {
  jobIdHex: `0x${string}`;
  carrierName: string;
  carrierAddress: string;
  price: UsdcMinor;
  fee: UsdcMinor;
  total: UsdcMinor;
  pickup: UsdcMinor;
  delivery: UsdcMinor;
  feeBps: number;
  pickupDeadline: number;
  containerNo: string;
  awardedAt?: UnixMs;
  fundedAt?: UnixMs;
  pickedUpAt?: UnixMs;
  deliveredAt?: UnixMs;
  onTime?: boolean;
  shipperExternal: boolean;
  txs: { create?: string; fund?: string; pickup?: string; delivery?: string; refund?: string };
}

export interface Shipment {
  id: string;
  load: Load;
  laneLabel: string;
  distanceKm: number;
  status: JobStatus;
  shipperPolicy: ShipperPolicy;
  source: 'form' | 'text' | 'api';
  sourceText?: string;
  auction: {
    openedAt?: UnixMs;
    closesAt?: UnixMs;
    invited: string[];
    bids: BidView[];
    counter?: CounterRound;
  };
  decision?: {
    result: PolicyResult;
    /** Broker fee rate the policy engine used (from the pricing tier at decision time). */
    feeBps: number;
    explanation: string;
    explainedBy: 'llm' | 'template';
    decidedAt: UnixMs;
  };
  job?: JobRecord;
  timeline: TimelineEvent[];
  error?: string;
}

export type ShipmentSize = ContainerSize;

class Store extends EventEmitter {
  private readonly shipments = new Map<string, Shipment>();

  add(shipment: Shipment): Shipment {
    this.shipments.set(shipment.id, shipment);
    this.changed(shipment);
    return shipment;
  }

  get(id: string): Shipment | undefined {
    return this.shipments.get(id);
  }

  list(): Shipment[] {
    return [...this.shipments.values()].sort((a, b) => b.load.createdAt - a.load.createdAt);
  }

  /** Applies a change and notifies listeners (the SSE streams). */
  update(id: string, change: (s: Shipment) => void): Shipment {
    const shipment = this.shipments.get(id);
    if (!shipment) throw new Error(`Unknown shipment ${id}`);
    change(shipment);
    this.changed(shipment);
    return shipment;
  }

  addEvent(id: string, event: Omit<TimelineEvent, 'ts'> & { ts?: UnixMs }): void {
    this.update(id, (s) => {
      s.timeline.push({ ts: Date.now(), ...event });
    });
  }

  /** Empties the load board for a fresh demo run. On-chain jobs and the HCS ledger are untouched. */
  clear(): number {
    const removed = this.shipments.size;
    this.shipments.clear();
    this.emit('cleared');
    this.scheduleSave();
    return removed;
  }

  private changed(shipment: Shipment): void {
    this.emit('shipment', shipment);
    this.scheduleSave();
  }

  // ---------- Persistence (a local JSON file, so restarts keep the load board) ----------

  private file: string | null = null;
  private saveTimer: NodeJS.Timeout | null = null;

  /** Loads saved shipments and keeps saving changes to `file`. */
  persistTo(file: string): number {
    this.file = file;
    if (!existsSync(file)) return 0;
    for (const shipment of reviveShipments(readFileSync(file, 'utf8'))) {
      // An auction interrupted by a restart cannot resume: close it with a clear reason.
      if (['POSTED', 'BIDDING', 'COUNTER', 'AWARDING'].includes(shipment.status)) {
        shipment.status = 'REJECTED';
        shipment.error = 'The broker restarted during this auction.';
      }
      this.shipments.set(shipment.id, shipment);
    }
    return this.shipments.size;
  }

  private scheduleSave(): void {
    if (!this.file || this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      mkdirSync(dirname(this.file!), { recursive: true });
      writeFileSync(this.file!, toJson(this.list()));
    }, 500);
  }
}

/** Amount fields saved as decimal strings that must come back as bigint. */
const BIGINT_KEYS = new Set([
  'maxBudget',
  'price',
  'target',
  'fee',
  'total',
  'pickup',
  'delivery',
  'approvalThreshold',
]);

export function reviveShipments(text: string): Shipment[] {
  return JSON.parse(text, (key, value: unknown) =>
    BIGINT_KEYS.has(key) && typeof value === 'string' && /^-?\d+$/.test(value)
      ? BigInt(value)
      : value,
  ) as Shipment[];
}

export const store = new Store();
store.setMaxListeners(200);
