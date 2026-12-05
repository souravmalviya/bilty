// Hedera helpers for the setup scripts. Testnet only: every client is built with Client.forTestnet().
import { AccountId, Client, PrivateKey } from '@hiero-ledger/sdk';
import { requireEnv } from './env.js';

/** Throws unless .env says testnet, so a script can never touch mainnet by accident. */
export function assertTestnet(): void {
  const network = requireEnv('HEDERA_NETWORK');
  if (network !== 'testnet') throw new Error(`HEDERA_NETWORK must be "testnet", got "${network}"`);
}

/** Accepts a raw ECDSA key (64 hex characters, with or without 0x) or a DER-encoded key. */
export function parsePrivateKey(text: string): PrivateKey {
  const clean = text.trim();
  if (/^(0x)?[0-9a-fA-F]{64}$/.test(clean)) {
    return PrivateKey.fromStringECDSA(clean.replace(/^0x/i, ''));
  }
  return PrivateKey.fromStringDer(clean);
}

export interface Operator {
  client: Client;
  accountId: AccountId;
  key: PrivateKey;
}

/** A testnet client paid for and signed by the account named in .env, for example `BROKER`. */
export function operatorFromEnv(prefix: string): Operator {
  assertTestnet();
  const accountId = AccountId.fromString(requireEnv(`${prefix}_ACCOUNT_ID`));
  const key = parsePrivateKey(requireEnv(`${prefix}_PRIVATE_KEY`));
  const client = Client.forTestnet().setOperator(accountId, key);
  return { client, accountId, key };
}

export function evmAddress(key: PrivateKey): string {
  const address = key.publicKey.toEvmAddress();
  return address.startsWith('0x') ? address : `0x${address}`;
}

export function hashscan(kind: 'account' | 'topic' | 'transaction', id: string): string {
  // The SDK prints transaction ids as 0.0.1@1700000000.123; HashScan uses 0.0.1-1700000000-123.
  const path = kind === 'transaction' ? id.replace('@', '-').replace(/\.(\d+)$/, '-$1') : id;
  return `https://hashscan.io/testnet/${kind}/${path}`;
}

/** GET from the Hedera mirror node REST API. Returns null on 404 (for example a brand new account). */
export async function mirrorGet<T>(path: string): Promise<T | null> {
  const response = await fetch(`${requireEnv('MIRROR_NODE_URL')}${path}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Mirror node returned ${response.status} for ${path}`);
  return (await response.json()) as T;
}
