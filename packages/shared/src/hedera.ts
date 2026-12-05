// Hedera testnet ids and links shared by every app.
import type { EvmAddress } from './types.js';

export const HEDERA_TESTNET_CHAIN_ID = 296;
export const HASHSCAN_TESTNET = 'https://hashscan.io/testnet';

/** Hedera entity id such as "0.0.429274" to its long-zero EVM address. */
export function entityIdToEvmAddress(id: string): EvmAddress {
  const match = /^0\.0\.(\d+)$/.exec(id.trim());
  if (!match) throw new Error(`Not a Hedera entity id: ${id}`);
  return `0x${BigInt(match[1]!).toString(16).padStart(40, '0')}`;
}

/** SDK transaction ids look like 0.0.5@1700000000.123456789; mirror node and HashScan use 0.0.5-1700000000-123456789. */
export function toMirrorTxId(txId: string): string {
  return txId.includes('@') ? txId.replace('@', '-').replace(/\.(\d+)$/, '-$1') : txId;
}

export type HashscanKind = 'account' | 'transaction' | 'topic' | 'contract' | 'token';

export function hashscanUrl(kind: HashscanKind, id: string): string {
  const path = kind === 'transaction' ? toMirrorTxId(id) : id;
  return `${HASHSCAN_TESTNET}/${kind}/${path}`;
}
