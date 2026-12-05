// The three carrier agents. Each has its own key (its ENS addr record), a cost model and a
// personality that changes how it bids, how hard it negotiates and how reliable it is.
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import type { ContainerSize } from '@bilty/shared';

loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

export interface Personality {
  id: 'c1' | 'c2' | 'c3';
  label: string;
  description: string;
  truck: string;
  /** Margin over cost on the first bid. */
  marginBps: number;
  /** Lowest margin it will accept in a counter-offer. */
  minMarginBps: number;
  /** Minutes until a truck can reach the pickup point. */
  readinessMinutes: number;
  averageSpeedKmh: number;
  sizes: ContainerSize[];
  /** How long it "thinks" before bidding, in ms. */
  thinkMs: [number, number];
  /** Delay between funding and pickup confirmation, in ms. The Hustler is late. */
  pickupDelayMs: number;
}

export const PERSONALITIES: Personality[] = [
  {
    id: 'c1',
    label: 'Steady',
    description: 'Mid-sized Navi Mumbai fleet. Fair prices, shows up on time.',
    truck: 'Prime mover with 40ft skeletal trailer',
    marginBps: 1_200,
    minMarginBps: 600,
    readinessMinutes: 60,
    averageSpeedKmh: 35,
    sizes: ['20ft', '40ft'],
    thinkMs: [2_500, 6_000],
    pickupDelayMs: 8_000,
  },
  {
    id: 'c2',
    label: 'Hustler',
    description: 'Owner-operator who bids low to win, and often runs late.',
    truck: 'Single-axle tractor with 20ft/40ft trailer',
    marginBps: 400,
    minMarginBps: 100,
    readinessMinutes: 45,
    averageSpeedKmh: 40,
    sizes: ['20ft', '40ft'],
    thinkMs: [1_000, 2_500],
    pickupDelayMs: 40_000,
  },
  {
    id: 'c3',
    label: 'Express',
    description:
      'Premium operator with trucks waiting near the port. Fastest, most expensive, 40ft only.',
    truck: 'Twin-axle prime mover, 40ft only',
    marginBps: 2_500,
    minMarginBps: 1_500,
    readinessMinutes: 20,
    averageSpeedKmh: 45,
    sizes: ['40ft'],
    thinkMs: [3_500, 8_000],
    pickupDelayMs: 4_000,
  },
];

export interface Carrier extends Personality {
  ensName: string;
  account: PrivateKeyAccount;
  hederaAccountId?: string;
  endpoint: string;
}

const parent = process.env['ENS_PARENT_NAME']?.trim() || 'bilty.eth';
export const PUBLIC_URL = process.env['PUBLIC_CARRIERS_URL']?.trim() || 'http://localhost:4100';

function keyFor(index: number): `0x${string}` {
  const raw = process.env[`CARRIER${index}_PRIVATE_KEY`]?.trim();
  if (raw) {
    const clean = raw.replace(/^0x/i, '').toLowerCase();
    const der = '3030020100300706052b8104000a04220420';
    return `0x${clean.startsWith(der) ? clean.slice(der.length) : clean}`;
  }
  console.warn(
    `CARRIER${index}_PRIVATE_KEY is not set: using a throwaway key for local testing only.`,
  );
  return generatePrivateKey();
}

export const FLEET: Carrier[] = PERSONALITIES.map((p, i) => {
  const accountId = process.env[`CARRIER${i + 1}_ACCOUNT_ID`]?.trim();
  return {
    ...p,
    ensName: `${p.id}.carriers.${parent}`,
    account: privateKeyToAccount(keyFor(i + 1)),
    ...(accountId ? { hederaAccountId: accountId } : {}),
    endpoint: `${PUBLIC_URL}/carriers/${p.id}`,
  };
});
