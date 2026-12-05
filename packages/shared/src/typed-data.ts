// EIP-712 typed data for everything an agent signs. Carriers sign bids, counter replies and
// pickups; the receiver signs proof of delivery, which BiltyEscrow verifies on-chain.
// The broker checks every carrier signature against the address in the carrier's ENS record.
import { keccak256, toHex } from 'viem';
import { HEDERA_TESTNET_CHAIN_ID } from './hedera.js';
import type { EvmAddress } from './types.js';

/** Domain for off-chain agent messages (bids, counter replies, pickups). */
export const AGENT_DOMAIN = {
  name: 'Bilty',
  version: '1',
  chainId: HEDERA_TESTNET_CHAIN_ID,
} as const;

/** Domain for proof of delivery, bound to the deployed escrow contract. */
export function escrowDomain(escrow: EvmAddress, chainId: number = HEDERA_TESTNET_CHAIN_ID) {
  return { name: 'BiltyEscrow', version: '1', chainId, verifyingContract: escrow } as const;
}

export const BID_TYPES = {
  Bid: [
    { name: 'loadId', type: 'string' },
    { name: 'carrierName', type: 'string' },
    { name: 'price', type: 'uint256' },
    { name: 'etaMinutes', type: 'uint32' },
    { name: 'expiresAt', type: 'uint64' },
  ],
} as const;

export const COUNTER_REPLY_TYPES = {
  CounterReply: [
    { name: 'loadId', type: 'string' },
    { name: 'carrierName', type: 'string' },
    { name: 'accept', type: 'bool' },
    { name: 'price', type: 'uint256' },
    { name: 'expiresAt', type: 'uint64' },
  ],
} as const;

export const PICKUP_TYPES = {
  Pickup: [
    { name: 'jobId', type: 'string' },
    { name: 'carrierName', type: 'string' },
    { name: 'containerNo', type: 'string' },
    { name: 'pickedUpAt', type: 'uint64' },
  ],
} as const;

export const POD_TYPES = {
  ProofOfDelivery: [
    { name: 'jobId', type: 'bytes32' },
    { name: 'containerNo', type: 'string' },
    { name: 'deliveredAt', type: 'uint64' },
  ],
} as const;

/** The bytes32 id used for a job inside BiltyEscrow. */
export function jobIdToBytes32(jobId: string): `0x${string}` {
  return keccak256(toHex(jobId));
}
