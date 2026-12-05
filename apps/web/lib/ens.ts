'use client';
// Live ENS reads from Sepolia, straight from the browser: nothing about the agents is hard-coded.
import { createPublicClient, http, type Address } from 'viem';
import { sepolia } from 'viem/chains';
import { normalize } from 'viem/ens';

const client = createPublicClient({
  chain: sepolia,
  transport: http(
    process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL ?? 'https://ethereum-sepolia-rpc.publicnode.com',
  ),
});

const universalResolverAddress = process.env.NEXT_PUBLIC_ENS_UNIVERSAL_RESOLVER as
  Address | undefined;

export const ENS_PARENT = process.env.NEXT_PUBLIC_ENS_PARENT ?? 'bilty.eth';

export const AGENT_KEYS = [
  'description',
  'agent-context',
  'agent-endpoint[a2a]',
  'agent-endpoint[web]',
  'payment-preference',
  'status',
  'reputation',
  'fee-bps',
  'url',
] as const;

export interface EnsProfile {
  name: string;
  address: Address | null;
  records: Partial<Record<(typeof AGENT_KEYS)[number], string>>;
  resolved: boolean;
}

export async function readEnsProfile(name: string): Promise<EnsProfile> {
  const normalized = normalize(name);
  const opts = universalResolverAddress ? { universalResolverAddress } : {};
  const address = await client.getEnsAddress({ name: normalized, ...opts }).catch(() => null);
  const entries = await Promise.all(
    AGENT_KEYS.map(async (key) => {
      const value = await client.getEnsText({ name: normalized, key, ...opts }).catch(() => null);
      return [key, value] as const;
    }),
  );
  const records = Object.fromEntries(entries.filter(([, v]) => v)) as EnsProfile['records'];
  return { name, address, records, resolved: Boolean(address) || Object.keys(records).length > 0 };
}

export const ensAppUrl = (name: string) => `https://sepolia.app.ens.domains/${name}`;
