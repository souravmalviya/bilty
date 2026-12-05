// Shapes returned by the broker API. Amounts are strings of minor units (USDC has 6 decimals).

export type JobStatus =
  | 'POSTED'
  | 'BIDDING'
  | 'COUNTER'
  | 'NEEDS_APPROVAL'
  | 'AWARDING'
  | 'AWARDED'
  | 'REJECTED'
  | 'FUNDED'
  | 'PICKED_UP'
  | 'DELIVERED'
  | 'PAID'
  | 'REFUNDED'
  | 'DISPUTED';

export interface ApiLoad {
  id: string;
  from: string;
  to: string;
  size: '20ft' | '40ft';
  pickupWindow: { start: number; end: number };
  maxBudget: string;
  shipperAccountId: string;
  shipperAddress: string;
  receiverAddress: string;
  containerNo?: string;
  createdAt: number;
}

export interface ApiBid {
  carrierName: string;
  address: string;
  price: string;
  etaMinutes: number;
  expiresAt: number;
  submittedAt: number;
  signature: string;
  countered?: boolean;
}

export interface ApiReason {
  rule: string;
  code: string;
  carrierName?: string;
  detail: string;
}

export interface ApiScored {
  bid: { carrierName: string; price: string; etaMinutes: number };
  priceScore: number;
  etaScore: number;
  reputationScore: number;
  score: number;
}

export interface ApiDecision {
  result: {
    decision: 'award' | 'needs_approval' | 'reject';
    winner?: { carrierName: string; price: string; fee: string; total: string; score: number };
    ranking: ApiScored[];
    reasons: ApiReason[];
  };
  feeBps: number;
  explanation: string;
  explainedBy: 'llm' | 'template';
  decidedAt: number;
}

export interface ApiJob {
  jobIdHex: `0x${string}`;
  carrierName: string;
  carrierAddress: string;
  price: string;
  fee: string;
  total: string;
  pickup: string;
  delivery: string;
  feeBps: number;
  pickupDeadline: number;
  containerNo: string;
  awardedAt?: number;
  fundedAt?: number;
  pickedUpAt?: number;
  deliveredAt?: number;
  onTime?: boolean;
  shipperExternal: boolean;
  txs: { create?: string; fund?: string; pickup?: string; delivery?: string; refund?: string };
}

export interface ApiEvent {
  type: string;
  ts: number;
  text: string;
  tx?: string;
  hcs?: { topic: string; sequence: number | null };
}

export interface Shipment {
  id: string;
  load: ApiLoad;
  laneLabel: string;
  distanceKm: number;
  status: JobStatus;
  shipperPolicy: { minReputationBps: number; approvalThreshold: string };
  source: 'form' | 'text' | 'api';
  sourceText?: string;
  auction: {
    openedAt?: number;
    closesAt?: number;
    invited: string[];
    bids: ApiBid[];
    counter?: {
      target: string;
      message: string;
      writtenBy: 'llm' | 'template';
      sentTo: string[];
      replies: { carrierName: string; accept: boolean; price: string }[];
    };
  };
  decision?: ApiDecision;
  job?: ApiJob;
  timeline: ApiEvent[];
  error?: string;
  parsedBy?: 'llm' | 'rules';
}

export interface LedgerLine {
  type: 'REV' | 'COST';
  kind: string;
  amount: string;
  asset: 'USDC' | 'HBAR';
  counterparty: string;
  external: boolean;
  tx: string | null;
  jobId?: string;
  note?: string;
  ts: number;
}

export interface Pnl {
  balances: { tinybars: string; usdc: string };
  rate: { centEquivalent: number; hbarEquivalent: number };
  treasuryUsd: string;
  dailyCostUsd: string;
  runwayDays: number | null;
  simulated: boolean;
  priceSource: string;
  tier: {
    tier: 'healthy' | 'tight' | 'critical' | 'paused';
    feeBps: number;
    optionalSpend: boolean;
    useLlm: boolean;
    acceptNewLoads: boolean;
  };
  pnl: {
    revenueUsd: string;
    costUsd: string;
    netUsd: string;
    externalRevenueUsd: string;
    revenueByKind: Record<string, string>;
    costByKind: Record<string, string>;
    externalPayers: string[];
    entries: number;
  };
  display: {
    treasury: string;
    dailyCost: string;
    revenue: string;
    cost: string;
    net: string;
    externalRevenue: string;
  };
}

export interface BrokerConfig {
  network: string;
  broker: { accountId: string; address: string; ens: string };
  escrow: string | null;
  /** Local preview: the chain is simulated. */
  preview?: boolean;
  usdc: { tokenId: string; address: string };
  topics: { jobs: string | null; ledger: string | null; decisions: string | null };
  demo: {
    enabled: boolean;
    shipper: { accountId: string; address: string } | null;
    receiver: string | null;
  };
  directory: 'ens' | 'local';
  ensParent: string;
  llm: { enabled: boolean; provider: 'openrouter' | 'anthropic' | null; model: string | null };
  auction: { windowMs: number; counterWindowMs: number };
  hashscan: { broker: string };
}

export interface CarrierInfo {
  ensName: string;
  address: string;
  endpoint: string;
  sizes: string[];
  status: 'active' | 'suspended';
  reputation: { jobs: number; onTimeBps: number; disputes: number };
  usdcAssociated: boolean;
  hederaAccountId?: string;
  description?: string;
  source: 'ens' | 'local';
  /** ENS text records the broker read from the carrier's resolver (ENS mode). */
  records?: Record<string, string>;
}
