// Broker configuration, read from the root .env locally or from the host's environment variables.
// Testnet only: anything other than HEDERA_NETWORK=testnet stops the process at startup.
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import { z } from 'zod';
import { entityIdToEvmAddress, type EvmAddress } from '@bilty/shared';

loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));
const flag = (fallback: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? fallback : v === 'true' || v === '1'));

const Env = z.object({
  HEDERA_NETWORK: z.literal('testnet'),
  HEDERA_RPC_URL: z.string().default('https://testnet.hashio.io/api'),
  MIRROR_NODE_URL: z.string().default('https://testnet.mirrornode.hedera.com'),
  BROKER_ACCOUNT_ID: z.string().min(5),
  BROKER_PRIVATE_KEY: z.string().min(64),
  SHIPPER_ACCOUNT_ID: optional,
  SHIPPER_PRIVATE_KEY: optional,
  RECEIVER_PRIVATE_KEY: optional,
  CARRIER1_ACCOUNT_ID: optional,
  CARRIER2_ACCOUNT_ID: optional,
  CARRIER3_ACCOUNT_ID: optional,
  USDC_TOKEN_ID: z.string().default('0.0.429274'),
  HCS_TOPIC_JOBS: optional,
  HCS_TOPIC_LEDGER: optional,
  HCS_TOPIC_DECISIONS: optional,
  ESCROW_ADDRESS: optional,
  X402_FACILITATOR_URL: z.string().default('https://api.testnet.blocky402.com'),
  QUOTE_ASSET: z.enum(['USDC', 'HBAR']).default('USDC'),
  QUOTE_PRICE_USDC: z.string().default('0.05'),
  QUOTE_PRICE_HBAR: z.string().default('0.5'),
  /** Another team's x402 service the broker buys from: a verified HBAR price for its treasury. */
  X402_PRICE_FEED_URL: z.string().default('https://usevouch.fly.dev/v1/price?pair=HBAR-USDC'),
  ERC8004_IDENTITY_REGISTRY: optional,
  BROKER_AGENT_ID: optional,
  SEPOLIA_RPC_URL: z.string().default('https://ethereum-sepolia-rpc.publicnode.com'),
  ENS_PARENT_NAME: z.string().default('bilty.eth'),
  ENS_UNIVERSAL_RESOLVER: optional,
  ENS_CARRIERS_REGISTRY: optional,
  ENS_WRITER_PRIVATE_KEY: optional,
  DIRECTORY_MODE: z.enum(['ens', 'local']).default('local'),
  CARRIERS_DIRECTORY_URL: z.string().default('http://localhost:4100/carriers'),
  ANTHROPIC_API_KEY: optional,
  OPENROUTER_API_KEY: optional,
  OPENROUTER_MODEL: z.string().default('anthropic/claude-haiku-5.5'),
  LLM_MODEL: z.string().default('claude-opus-5-5'),
  PORT: z.coerce.number().default(4000),
  PUBLIC_BROKER_URL: z.string().default('http://localhost:4000'),
  PUBLIC_WEB_URL: z.string().default('http://localhost:3000'),
  DEMO_MODE: flag(true),
  /** Local UI checks only: no transactions, made-up hashes, banner on every page. Never for the demo. */
  PREVIEW_MODE: flag(false),
  AUCTION_WINDOW_MS: z.coerce.number().default(20_000),
  COUNTER_WINDOW_MS: z.coerce.number().default(10_000),
  ON_TIME_WINDOW_MS: z.coerce.number().default(25_000),
  SUSPEND_BELOW_BPS: z.coerce.number().default(6_000),
  MAX_LOADS_PER_HOUR: z.coerce.number().default(40),
  /** Where the load board is saved between restarts. */
  DATA_FILE: z.string().default(fileURLToPath(new URL('../data/shipments.json', import.meta.url))),
  OWN_WALLETS: optional,
});

const env = Env.parse(process.env);

/** Accepts a raw ECDSA key (with or without 0x) or a DER-encoded secp256k1 key. */
export function toRawKey(key: string): `0x${string}` {
  const clean = key.trim().replace(/^0x/i, '').toLowerCase();
  const der = '3030020100300706052b8104000a04220420';
  const raw = clean.startsWith(der) ? clean.slice(der.length) : clean;
  if (!/^[0-9a-f]{64}$/.test(raw)) throw new Error('Unrecognised private key format');
  return `0x${raw}`;
}

const brokerAccount = privateKeyToAccount(toRawKey(env.BROKER_PRIVATE_KEY));
const shipperAccount = env.SHIPPER_PRIVATE_KEY
  ? privateKeyToAccount(toRawKey(env.SHIPPER_PRIVATE_KEY))
  : undefined;
const receiverAccount = env.RECEIVER_PRIVATE_KEY
  ? privateKeyToAccount(toRawKey(env.RECEIVER_PRIVATE_KEY))
  : undefined;

/** Accounts and addresses that belong to the builder. Payments from these are internal revenue. */
const ownWallets = new Set(
  [
    env.BROKER_ACCOUNT_ID,
    env.SHIPPER_ACCOUNT_ID,
    env.CARRIER1_ACCOUNT_ID,
    env.CARRIER2_ACCOUNT_ID,
    env.CARRIER3_ACCOUNT_ID,
    brokerAccount.address,
    shipperAccount?.address,
    receiverAccount?.address,
    ...(env.OWN_WALLETS?.split(',') ?? []),
  ]
    .filter((v): v is string => Boolean(v))
    .map((v) => v.trim().toLowerCase()),
);

export const config = {
  ...env,
  brokerAccount,
  shipperAccount: shipperAccount as PrivateKeyAccount | undefined,
  receiverAccount: receiverAccount as PrivateKeyAccount | undefined,
  usdcAddress: entityIdToEvmAddress(env.USDC_TOKEN_ID),
  escrowAddress: env.ESCROW_ADDRESS as EvmAddress | undefined,
  isOwnWallet: (id: string | undefined | null) => (id ? ownWallets.has(id.toLowerCase()) : false),
};

export type Config = typeof config;
