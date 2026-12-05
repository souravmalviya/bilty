// Domain types shared by the broker, the carrier agents and the web dashboard.
// Money is always a bigint in minor units: USDC has 6 decimals, HBAR has 8 (tinybars).

/** USDC amount in minor units: 1 USDC = 1_000_000n. */
export type UsdcMinor = bigint;

/** Basis points, always an integer: 10_000 bps = 100%. */
export type Bps = number;

/** Unix time in milliseconds. */
export type UnixMs = number;

/** A 20-byte EVM address, also used on Hedera (ECDSA accounts with an EVM alias). */
export type EvmAddress = `0x${string}`;

export type ContainerSize = '20ft' | '40ft';

/** A shipper's request to move one container. */
export interface Load {
  id: string;
  /** Pickup location code, for example "JNPT". */
  from: string;
  /** Drop location code, for example "Bhiwandi". */
  to: string;
  size: ContainerSize;
  pickupWindow: { start: UnixMs; end: UnixMs };
  /** The most the shipper will pay in total: carrier price plus broker fee. */
  maxBudget: UsdcMinor;
  /** Hedera account id of the shipper, for example "0.0.12345". */
  shipperAccountId: string;
  shipperAddress: EvmAddress;
  /** Only this address can sign proof of delivery. */
  receiverAddress: EvmAddress;
  containerNo?: string;
  createdAt: UnixMs;
}

/** Carrier track record, stored as the `reputation` text record on its ENS name. */
export interface Reputation {
  jobs: number;
  onTimeBps: Bps;
  disputes: number;
}

export type CarrierStatus = 'active' | 'suspended';

/** What the broker knows about a carrier, read from ENS and the Hedera mirror node. */
export interface CarrierProfile {
  /** Full ENS name, for example "c1.carriers.bilty.eth". */
  ensName: string;
  /** The ENS `addr` record. Bids must be signed by this address. */
  address: EvmAddress;
  hederaAccountId?: string;
  sizes: ContainerSize[];
  status: CarrierStatus;
  reputation: Reputation;
  /** True when the carrier's Hedera account can receive USDC (checked on the mirror node). */
  usdcAssociated: boolean;
}

/** A carrier's signed offer for a load. The signature is checked before the policy engine runs. */
export interface Bid {
  loadId: string;
  /** ENS name of the carrier. */
  carrierName: string;
  price: UsdcMinor;
  etaMinutes: number;
  expiresAt: UnixMs;
  submittedAt: UnixMs;
  signature: `0x${string}`;
}

/** Off-chain job status kept by the broker and mirrored to the HCS jobs topic. */
export type JobStatus =
  | 'POSTED'
  | 'BIDDING'
  | 'COUNTER'
  | 'NEEDS_APPROVAL'
  /** The policy awarded the load and the escrow job is being created on-chain. */
  | 'AWARDING'
  | 'AWARDED'
  | 'REJECTED'
  | 'FUNDED'
  | 'PICKED_UP'
  | 'DELIVERED'
  | 'PAID'
  | 'REFUNDED'
  | 'DISPUTED';

/** Job status inside the BiltyEscrow contract. */
export type EscrowStatus =
  'None' | 'Created' | 'Funded' | 'PickedUp' | 'Completed' | 'Refunded' | 'Disputed';

export interface Job {
  id: string;
  loadId: string;
  status: JobStatus;
  carrierName?: string;
  /** Carrier price after the counter round. */
  price?: UsdcMinor;
  /** Broker fee, paid at delivery. */
  fee?: UsdcMinor;
  createdAt: UnixMs;
  updatedAt: UnixMs;
}

export type LedgerType = 'REV' | 'COST';

export type LedgerKind =
  'broker_fee' | 'x402_quote' | 'x402_purchase' | 'gas' | 'llm_offchain' | 'swap';

export type Asset = 'USDC' | 'HBAR';

/** One line of the broker's revenue and cost ledger, published on the HCS ledger topic. */
export interface LedgerEntry {
  type: LedgerType;
  kind: LedgerKind;
  /** Minor units of `asset`: USDC has 6 decimals, HBAR has 8 (tinybars). */
  amount: bigint;
  asset: Asset;
  /** Hedera account id or name of the other party. */
  counterparty: string;
  /** True only when the counterparty is not one of the builder's own wallets. */
  external: boolean;
  /** Hedera transaction id, or null for off-chain costs such as LLM calls. */
  tx: string | null;
  jobId?: string;
  /** Short context, for example "3 transactions" for a batched gas line. */
  note?: string;
  ts: UnixMs;
}

/** Scoring weights in basis points. They must add up to 10_000. */
export interface ScoreWeights {
  price: Bps;
  eta: Bps;
  reputation: Bps;
}

/** Rules a shipper sets for its loads. The budget itself is on each load. */
export interface ShipperPolicy {
  /** Carriers whose reputation score is below this are not considered. */
  minReputationBps: Bps;
  /** Awards whose total (price plus fee) is at or above this wait for human approval. */
  approvalThreshold: UsdcMinor;
  weights: ScoreWeights;
}

/** The broker's own state that affects every decision. */
export interface BrokerState {
  feeBps: Bps;
  /** True when runway is too low to take new loads. */
  paused: boolean;
}
