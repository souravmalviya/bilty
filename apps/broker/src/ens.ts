// ENS (Sepolia, ENSv2) for the broker. Only the parent name is configured; everything else is
// read live: parent registry -> carriers subregistry -> LabelRegistered events -> each carrier's
// resolver -> its records. The broker writes only the two records it was delegated on each
// carrier (reputation and status), signing with its own key.
import {
  createPublicClient,
  createWalletClient,
  decodeAbiParameters,
  decodeFunctionResult,
  encodeFunctionData,
  http,
  namehash,
  type Address,
  type Hex,
} from 'viem';
import { sepolia } from 'viem/chains';
import {
  CARRIER_TEXT_KEYS,
  COIN_TYPE_ETH,
  dnsEncode,
  ensProfileAbi,
  ensRegistryAbi,
  ensResolverAbi,
  ENSV2_SEPOLIA,
  labelId,
  type Reputation,
} from '@bilty/shared';
import { config } from './config.js';
import type { CarrierEntry } from './directory.js';
import { usdcReady } from './directory.js';

const transport = http(config.SEPOLIA_RPC_URL, { retryCount: 3, timeout: 30_000 });
const client = createPublicClient({ chain: sepolia, transport });
const writer = createWalletClient({ chain: sepolia, transport, account: config.brokerAccount });

const ethRegistry = (process.env['ENS_ETH_REGISTRY'] ?? ENSV2_SEPOLIA.ethRegistry) as Address;
const parentLabel = config.ENS_PARENT_NAME.split('.')[0]!;

let fleetRegistry: Address | null = null;

/** Finds the fleet registry from the parent name, live (no stored address needed). */
async function carriersRegistry(): Promise<Address> {
  if (fleetRegistry) return fleetRegistry;
  const parentRegistry = await client.readContract({
    address: ethRegistry,
    abi: ensRegistryAbi,
    functionName: 'getSubregistry',
    args: [parentLabel],
  });
  const fleet = await client.readContract({
    address: parentRegistry,
    abi: ensRegistryAbi,
    functionName: 'getSubregistry',
    args: ['carriers'],
  });
  if (/^0x0+$/.test(fleet))
    throw new Error(`carriers.${config.ENS_PARENT_NAME} has no registry yet`);
  fleetRegistry = fleet;
  return fleet;
}

async function readText(resolver: Address, name: string, key: string): Promise<string> {
  const data = encodeFunctionData({
    abi: ensProfileAbi,
    functionName: 'text',
    args: [namehash(name), key],
  });
  const result = await client.readContract({
    address: resolver,
    abi: ensResolverAbi,
    functionName: 'resolve',
    args: [dnsEncode(name), data],
  });
  return decodeFunctionResult({ abi: ensProfileAbi, functionName: 'text', data: result });
}

async function readAddress(resolver: Address, name: string): Promise<Address | null> {
  const data = encodeFunctionData({
    abi: ensProfileAbi,
    functionName: 'addr',
    args: [namehash(name), COIN_TYPE_ETH],
  });
  const result = await client.readContract({
    address: resolver,
    abi: ensResolverAbi,
    functionName: 'resolve',
    args: [dnsEncode(name), data],
  });
  const bytes = decodeFunctionResult({
    abi: ensProfileAbi,
    functionName: 'addr',
    data: result,
  }) as Hex;
  return bytes.length === 42 ? (bytes as Address) : null;
}

function parseReputation(value: string | undefined): Reputation {
  try {
    const parsed = JSON.parse(value ?? '') as Partial<Reputation>;
    return {
      jobs: Math.max(0, Math.trunc(Number(parsed.jobs ?? 0))),
      onTimeBps: Math.min(10_000, Math.max(0, Math.trunc(Number(parsed.onTimeBps ?? 8_000)))),
      disputes: Math.max(0, Math.trunc(Number(parsed.disputes ?? 0))),
    };
  } catch {
    return { jobs: 0, onTimeBps: 8_000, disputes: 0 };
  }
}

let cache: { at: number; carriers: CarrierEntry[] } | null = null;

export async function discoverCarriers(): Promise<CarrierEntry[]> {
  if (cache && Date.now() - cache.at < 20_000) return cache.carriers;
  try {
    return await discoverFromChain();
  } catch (error) {
    // Public Sepolia RPCs are load-balanced and sometimes flaky. Carriers change rarely, so the
    // last good list is a safe answer; an auction should not fail on one bad RPC response.
    if (cache) {
      console.warn('[ens] discovery failed, using the last good list:', (error as Error).message);
      return cache.carriers;
    }
    throw error;
  }
}

async function discoverFromChain(): Promise<CarrierEntry[]> {
  const registry = await carriersRegistry();
  // A few blocks behind the head: behind a load balancer, the node answering getLogs can be a
  // block behind the one that answered getBlockNumber ("block range extends beyond head").
  const head = await client.getBlockNumber();
  const latest = head > 3n ? head - 3n : head;
  const configured = process.env['ENS_CARRIERS_FROM_BLOCK'];
  const fromBlock = configured ? BigInt(configured) : latest > 45_000n ? latest - 45_000n : 0n;
  const logs = await client.getContractEvents({
    address: registry,
    abi: ensRegistryAbi,
    eventName: 'LabelRegistered',
    fromBlock,
    toBlock: latest,
  });
  const labels = [
    ...new Set(logs.map((log) => log.args.label).filter((l): l is string => Boolean(l))),
  ];
  const now = BigInt(Math.floor(Date.now() / 1000));

  const found = await Promise.all(
    labels.map(async (label): Promise<CarrierEntry | null> => {
      const expiry = await client.readContract({
        address: registry,
        abi: ensRegistryAbi,
        functionName: 'getExpiry',
        args: [labelId(label)],
      });
      if (expiry <= now) return null; // unregistered or expired: pruned from the fleet
      const resolver = await client.readContract({
        address: registry,
        abi: ensRegistryAbi,
        functionName: 'getResolver',
        args: [label],
      });
      if (/^0x0+$/.test(resolver)) return null;
      const ensName = `${label}.carriers.${config.ENS_PARENT_NAME}`;
      const [address, ...texts] = await Promise.all([
        readAddress(resolver, ensName),
        ...CARRIER_TEXT_KEYS.map((key) => readText(resolver, ensName, key).catch(() => '')),
      ]);
      const records = Object.fromEntries(CARRIER_TEXT_KEYS.map((key, i) => [key, texts[i] ?? '']));
      const endpoint = records['agent-endpoint[a2a]'];
      if (!address || !endpoint) return null;
      const hederaAccountId = records['hedera-account'] || undefined;
      return {
        ensName,
        address,
        endpoint: endpoint.replace(/\/$/, ''),
        sizes: (records['freight-sizes'] || '20ft,40ft')
          .split(',')
          .map((s) => s.trim()) as CarrierEntry['sizes'],
        status: records['status'] === 'active' ? 'active' : 'suspended',
        reputation: parseReputation(records['reputation']),
        usdcAssociated: await usdcReady(hederaAccountId ?? address),
        ...(hederaAccountId ? { hederaAccountId } : {}),
        description: records['description'] ?? '',
        source: 'ens',
        records,
      };
    }),
  );
  const carriers = found
    .filter((c): c is CarrierEntry => c !== null)
    .sort((a, b) => a.ensName.localeCompare(b.ensName));
  cache = { at: Date.now(), carriers };
  return carriers;
}

async function resolverOf(carrierName: string): Promise<{ resolver: Address; label: string }> {
  const label = carrierName.split('.')[0]!;
  const registry = await carriersRegistry();
  const resolver = await client.readContract({
    address: registry,
    abi: ensRegistryAbi,
    functionName: 'getResolver',
    args: [label],
  });
  return { resolver, label };
}

export async function readReputation(carrierName: string): Promise<Reputation | null> {
  const { resolver } = await resolverOf(carrierName);
  return parseReputation(await readText(resolver, carrierName, 'reputation').catch(() => ''));
}

/** Writes the carrier's reputation (and status, if given) with the broker's delegated role. */
export async function writeCarrierRecords(
  carrierName: string,
  records: { reputation?: Reputation; status?: 'active' | 'suspended' },
): Promise<string | null> {
  const { resolver } = await resolverOf(carrierName);
  const dns = dnsEncode(carrierName);
  const calls: Hex[] = [];
  if (records.reputation) {
    calls.push(
      encodeFunctionData({
        abi: ensResolverAbi,
        functionName: 'setText',
        args: [dns, 'reputation', JSON.stringify(records.reputation)],
      }),
    );
  }
  if (records.status) {
    calls.push(
      encodeFunctionData({
        abi: ensResolverAbi,
        functionName: 'setText',
        args: [dns, 'status', records.status],
      }),
    );
  }
  if (calls.length === 0) return null;
  try {
    const hash = await writer.writeContract({
      address: resolver,
      abi: ensResolverAbi,
      functionName: 'multicall',
      args: [calls],
    });
    await client.waitForTransactionReceipt({ hash });
    cache = null;
    return hash;
  } catch (error) {
    console.error(`[ens] write ${carrierName} failed:`, (error as Error).message);
    return null;
  }
}

/** Decodes an ENSIP-24 data record holding one ABI-encoded address (ENSIP-28 accounts). */
export function decodeAccounts(value: Hex): Address | null {
  try {
    return decodeAbiParameters([{ type: 'address' }], value)[0];
  } catch {
    return null;
  }
}
