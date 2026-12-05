// Builds Bilty's ENS identity on Sepolia (ENSv2). Safe to rerun: every contract is deployed at a
// predictable address, so existing pieces are detected and only their records are refreshed.
//   1. parent name (ENS_PARENT_NAME, e.g. bilty.eth): registered if free, paid in testnet MockUSDC
//   2. broker.<parent>: own resolver with agent records (ENSIP-25, 26, 28, 31)
//   3. carriers.<parent>: the fleet subtree with its own registry; c1..c3 under it, each owned by
//      the carrier key and with its own resolver
//   4. on each carrier resolver the broker may set only `reputation` and `status`
import { randomBytes } from 'node:crypto';
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  http,
  namehash,
  parseAbi,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
  type PrivateKeyAccount,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import {
  agentRegistrationKey,
  allRoles,
  COIN_TYPE_ETH,
  COIN_TYPE_HEDERA_TESTNET,
  dnsEncode,
  encodeAccountsRecord,
  encodeConsentRecord,
  ENSIP28_DOMAIN,
  ENSIP28_TYPES,
  ensFactoryAbi,
  ensRegistrarAbi,
  ensRegistryAbi,
  ensResolverAbi,
  ensSalt,
  ENSV2_SEPOLIA,
  ERC7930_USDC_HEDERA,
  labelId,
  REGISTRY_ROLES,
  RESOLVER_ROLES,
  withAdmin,
} from '@bilty/shared';
import { optionalEnv, rawKey, requireEnv, writeEnv } from './env.js';

const mockUsdcAbi = parseAbi([
  'function mint(address to, uint256 amount)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function balanceOf(address account) view returns (uint256)',
  'function allowance(address owner, address spender) view returns (uint256)',
]);

const CARRIER_PROFILES = [
  {
    id: 'c1',
    label: 'Steady',
    sizes: '20ft,40ft',
    about: 'Mid-sized Navi Mumbai fleet. Fair prices, on time.',
  },
  {
    id: 'c2',
    label: 'Hustler',
    sizes: '20ft,40ft',
    about: 'Owner-operator who bids low to win, and often runs late.',
  },
  {
    id: 'c3',
    label: 'Express',
    sizes: '40ft',
    about: 'Premium operator near the port. Fastest, most expensive, 40ft only.',
  },
];

const addr = {
  ethRegistry: (optionalEnv('ENS_ETH_REGISTRY') ?? ENSV2_SEPOLIA.ethRegistry) as Address,
  ethRegistrar: (optionalEnv('ENS_ETH_REGISTRAR') ?? ENSV2_SEPOLIA.ethRegistrar) as Address,
  factory: (optionalEnv('ENS_VERIFIABLE_FACTORY') ?? ENSV2_SEPOLIA.verifiableFactory) as Address,
  userRegistryImpl: (optionalEnv('ENS_USER_REGISTRY_IMPL') ??
    ENSV2_SEPOLIA.userRegistryImpl) as Address,
  resolverImpl: (optionalEnv('ENS_RESOLVER_IMPL') ??
    ENSV2_SEPOLIA.permissionedResolverImpl) as Address,
  mockUsdc: (optionalEnv('ENS_PAYMENT_TOKEN') ?? ENSV2_SEPOLIA.mockUsdc) as Address,
};

const parentName = requireEnv('ENS_PARENT_NAME').toLowerCase();
const [parentLabel, tld, ...rest] = parentName.split('.');
if (!parentLabel || tld !== 'eth' || rest.length > 0)
  throw new Error('ENS_PARENT_NAME must look like name.eth');

const owner = privateKeyToAccount(rawKey(requireEnv('ENS_OWNER_PRIVATE_KEY')));
const broker = privateKeyToAccount(rawKey(requireEnv('BROKER_PRIVATE_KEY')));
const carriers = CARRIER_PROFILES.map((p, i) => ({
  ...p,
  account: privateKeyToAccount(rawKey(requireEnv(`CARRIER${i + 1}_PRIVATE_KEY`))),
  hederaId: optionalEnv(`CARRIER${i + 1}_ACCOUNT_ID`) ?? '',
}));
const urls = {
  broker: (optionalEnv('PUBLIC_BROKER_URL') ?? 'http://localhost:4000').replace(/\/$/, ''),
  carriers: (optionalEnv('PUBLIC_CARRIERS_URL') ?? 'http://localhost:4100').replace(/\/$/, ''),
  web: (optionalEnv('PUBLIC_WEB_URL') ?? 'http://localhost:3000').replace(/\/$/, ''),
};

const transport = http(
  optionalEnv('SEPOLIA_RPC_URL') ?? 'https://ethereum-sepolia-rpc.publicnode.com',
);
const client = createPublicClient({ chain: sepolia, transport });
const wallet = createWalletClient({ chain: sepolia, transport, account: owner });

const OWNER_REGISTRY_GRANT = withAdmin(allRoles(REGISTRY_ROLES));
const RESOLVER_GRANT = withAdmin(allRoles(RESOLVER_ROLES));
const NAME_OWNER_ROLES = withAdmin(
  REGISTRY_ROLES.SET_RESOLVER | REGISTRY_ROLES.SET_SUBREGISTRY | REGISTRY_ROLES.RENEW,
);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

async function send(label: string, request: Parameters<typeof wallet.writeContract>[0]) {
  const hash = await wallet.writeContract(request);
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`${label} reverted: ${hash}`);
  console.log(`  ${label}  https://sepolia.etherscan.io/tx/${hash}`);
  return receipt;
}

async function deployProxy(purpose: string, implementation: Address, data: Hex) {
  const salt = ensSalt(purpose);
  const address = await client.readContract({
    address: addr.factory,
    abi: ensFactoryAbi,
    functionName: 'predictProxyAddress',
    args: [owner.address, salt],
  });
  const code = await client.getCode({ address });
  if (code && code !== '0x') return { address, created: false, block: null as bigint | null };
  const receipt = await send(`deploy ${purpose}`, {
    address: addr.factory,
    abi: ensFactoryAbi,
    functionName: 'deployProxy',
    args: [implementation, salt, data],
    account: owner,
    chain: sepolia,
  });
  return { address, created: true, block: receipt.blockNumber };
}

interface Records {
  address?: Address;
  texts: Record<string, string>;
  /** Written only when the resolver is first created; afterwards the broker maintains them. */
  live?: Record<string, string>;
  datas: Record<string, Hex>;
}

function setterCalls(name: string, records: Records, firstTime: boolean): Hex[] {
  const dns = dnsEncode(name);
  const calls: Hex[] = [];
  if (records.address) {
    for (const coinType of [COIN_TYPE_ETH, COIN_TYPE_HEDERA_TESTNET]) {
      calls.push(
        encodeFunctionData({
          abi: ensResolverAbi,
          functionName: 'setAddress',
          args: [dns, coinType, records.address],
        }),
      );
    }
  }
  const texts = firstTime ? { ...records.texts, ...records.live } : records.texts;
  for (const [key, value] of Object.entries(texts)) {
    calls.push(
      encodeFunctionData({ abi: ensResolverAbi, functionName: 'setText', args: [dns, key, value] }),
    );
  }
  for (const [key, value] of Object.entries(records.datas)) {
    calls.push(
      encodeFunctionData({ abi: ensResolverAbi, functionName: 'setData', args: [dns, key, value] }),
    );
  }
  return calls;
}

async function ensureResolver(
  purpose: string,
  name: string,
  grantees: Address[],
  records: Records,
) {
  const grants = grantees.map((account) => ({ account, roleBitmap: RESOLVER_GRANT }));
  const init = encodeFunctionData({
    abi: ensResolverAbi,
    functionName: 'initialize',
    args: [grants, setterCalls(name, records, true)],
  });
  const { address, created } = await deployProxy(purpose, addr.resolverImpl, init);
  if (!created) {
    await send(`refresh records of ${name}`, {
      address,
      abi: ensResolverAbi,
      functionName: 'multicall',
      args: [setterCalls(name, records, false)],
      account: owner,
      chain: sepolia,
    });
  } else {
    console.log(`  resolver for ${name}: ${address}`);
  }
  return address;
}

async function ensureSubname(
  registry: Address,
  label: string,
  nameOwner: Address,
  subregistry: Address,
  resolver: Address,
  expiry: bigint,
) {
  const id = labelId(label);
  const current = await client.readContract({
    address: registry,
    abi: ensRegistryAbi,
    functionName: 'getExpiry',
    args: [id],
  });
  if (current > BigInt(Math.floor(Date.now() / 1000))) {
    const [sub, res] = await Promise.all([
      client.readContract({
        address: registry,
        abi: ensRegistryAbi,
        functionName: 'getSubregistry',
        args: [label],
      }),
      client.readContract({
        address: registry,
        abi: ensRegistryAbi,
        functionName: 'getResolver',
        args: [label],
      }),
    ]);
    if (!same(sub, subregistry)) {
      await send(`set subregistry of ${label}`, {
        address: registry,
        abi: ensRegistryAbi,
        functionName: 'setSubregistry',
        args: [id, subregistry],
        account: owner,
        chain: sepolia,
      });
    }
    if (!same(res, resolver)) {
      await send(`set resolver of ${label}`, {
        address: registry,
        abi: ensRegistryAbi,
        functionName: 'setResolver',
        args: [id, resolver],
        account: owner,
        chain: sepolia,
      });
    }
    return;
  }
  await send(`register ${label}`, {
    address: registry,
    abi: ensRegistryAbi,
    functionName: 'register',
    args: [label, nameOwner, subregistry, resolver, NAME_OWNER_ROLES, expiry],
    account: owner,
    chain: sepolia,
  });
}

async function consent(account: PrivateKeyAccount, name: string): Promise<Record<string, Hex>> {
  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + 365 * 86_400);
  const signature = await account.signTypedData({
    domain: ENSIP28_DOMAIN,
    types: ENSIP28_TYPES,
    primaryType: 'Consent',
    message: { node: namehash(name), accountChainId: 296n, account: account.address, expiresAt },
  });
  return {
    'accounts[296]': encodeAccountsRecord(account.address),
    [`accounts[296][${account.address.toLowerCase()}]`]: encodeConsentRecord(expiresAt, signature),
  };
}

async function registerParent(registry: Address, resolver: Address) {
  const available = await client.readContract({
    address: addr.ethRegistrar,
    abi: ensRegistrarAbi,
    functionName: 'isAvailable',
    args: [parentLabel!],
  });
  if (!available) {
    const tokenOwner = await client.readContract({
      address: addr.ethRegistry,
      abi: ensRegistryAbi,
      functionName: 'getOwner',
      args: [labelId(parentLabel!)],
    });
    if (!same(tokenOwner, owner.address)) {
      throw new Error(
        `${parentName} belongs to ${tokenOwner}, not to the ENS_OWNER_PRIVATE_KEY account ${owner.address}`,
      );
    }
    console.log(`${parentName} is already yours`);
    await ensureSubname(addr.ethRegistry, parentLabel!, owner.address, registry, resolver, 0n);
    return;
  }
  console.log(`Registering ${parentName} for one year`);
  const duration = 31_536_000n;
  const secret = `0x${randomBytes(32).toString('hex')}` as Hex;
  const commitment = await client.readContract({
    address: addr.ethRegistrar,
    abi: ensRegistrarAbi,
    functionName: 'makeCommitment',
    args: [parentLabel!, owner.address, secret, registry, resolver, duration, zeroHash],
  });
  await send('commit', {
    address: addr.ethRegistrar,
    abi: ensRegistrarAbi,
    functionName: 'commit',
    args: [commitment],
    account: owner,
    chain: sepolia,
  });
  console.log('  waiting 70s for the commitment to mature');
  await sleep(70_000);
  const [base, premium] = await client.readContract({
    address: addr.ethRegistrar,
    abi: ensRegistrarAbi,
    functionName: 'getRegisterPrice',
    args: [parentLabel!, duration, addr.mockUsdc],
  });
  const price = base + premium;
  const balance = await client.readContract({
    address: addr.mockUsdc,
    abi: mockUsdcAbi,
    functionName: 'balanceOf',
    args: [owner.address],
  });
  if (balance < price) {
    await send('mint testnet MockUSDC for the fee', {
      address: addr.mockUsdc,
      abi: mockUsdcAbi,
      functionName: 'mint',
      args: [owner.address, price * 2n],
      account: owner,
      chain: sepolia,
    });
  }
  const allowance = await client.readContract({
    address: addr.mockUsdc,
    abi: mockUsdcAbi,
    functionName: 'allowance',
    args: [owner.address, addr.ethRegistrar],
  });
  if (allowance < price) {
    await send('approve fee', {
      address: addr.mockUsdc,
      abi: mockUsdcAbi,
      functionName: 'approve',
      args: [addr.ethRegistrar, price],
      account: owner,
      chain: sepolia,
    });
  }
  await send(`register ${parentName}`, {
    address: addr.ethRegistrar,
    abi: ensRegistrarAbi,
    functionName: 'register',
    args: [
      parentLabel!,
      owner.address,
      secret,
      registry,
      resolver,
      duration,
      addr.mockUsdc,
      zeroHash,
    ],
    account: owner,
    chain: sepolia,
  });
}

async function main(): Promise<void> {
  const eth = await client.getBalance({ address: owner.address });
  console.log(`ENS owner ${owner.address}, ${Number(eth) / 1e18} Sepolia ETH`);
  if (eth < 10n ** 16n)
    throw new Error('Send at least 0.05 Sepolia ETH to the ENS owner address first');

  const registryInit = encodeFunctionData({
    abi: ensRegistryAbi,
    functionName: 'initialize',
    args: [[{ account: owner.address, roleBitmap: OWNER_REGISTRY_GRANT }]],
  });

  console.log(`\n1. ${parentName}`);
  const parentRegistry = await deployProxy('registry:parent', addr.userRegistryImpl, registryInit);
  const parentResolver = await ensureResolver('resolver:parent', parentName, [owner.address], {
    texts: {
      description: 'Bilty: an agent-run freight market for Indian container trucking.',
      'agent-context': `Bilty agents live here. Broker: broker.${parentName}. Carrier fleet: carriers.${parentName}. Each carrier has its own resolver; the broker may edit only reputation and status.`,
      url: urls.web,
    },
    datas: {},
  });
  await registerParent(parentRegistry.address, parentResolver);
  const expiry = await client.readContract({
    address: addr.ethRegistry,
    abi: ensRegistryAbi,
    functionName: 'getExpiry',
    args: [labelId(parentLabel!)],
  });

  console.log(`\n2. broker.${parentName}`);
  const brokerName = `broker.${parentName}`;
  const agentId = optionalEnv('BROKER_AGENT_ID');
  const brokerResolver = await ensureResolver(
    'resolver:broker',
    brokerName,
    [owner.address, broker.address],
    {
      address: broker.address,
      texts: {
        description:
          'Bilty broker agent: auctions container loads among carrier agents and escrows USDC on Hedera.',
        'agent-context':
          'Freight broker for Indian container trucking. Sells lane quotes over x402 (hedera:testnet), books loads, pays carriers through BiltyEscrow, publishes its ledger on HCS.',
        'agent-endpoint[a2a]': `${urls.broker}/.well-known/agent-card.json`,
        'agent-endpoint[web]': urls.web,
        url: urls.web,
        'hedera-account': optionalEnv('BROKER_ACCOUNT_ID') ?? '',
        'fee-bps': '500',
        ...(agentId ? { [agentRegistrationKey(agentId)]: '1' } : {}),
      },
      live: { status: 'active' },
      datas: { 'payment-preference': ERC7930_USDC_HEDERA, ...(await consent(broker, brokerName)) },
    },
  );
  await ensureSubname(
    parentRegistry.address,
    'broker',
    owner.address,
    zeroAddress,
    brokerResolver,
    expiry,
  );

  console.log(`\n3. carriers.${parentName}`);
  const fleet = await deployProxy('registry:carriers', addr.userRegistryImpl, registryInit);
  if (fleet.block) writeEnv({ ENS_CARRIERS_FROM_BLOCK: fleet.block.toString() });
  await ensureSubname(
    parentRegistry.address,
    'carriers',
    owner.address,
    fleet.address,
    zeroAddress,
    expiry,
  );

  for (const carrier of carriers) {
    const name = `${carrier.id}.carriers.${parentName}`;
    console.log(`\n   ${name}`);
    const resolver = await ensureResolver(
      `resolver:${carrier.id}`,
      name,
      [owner.address, carrier.account.address],
      {
        address: carrier.account.address,
        texts: {
          description: `${carrier.label}: ${carrier.about}`,
          'agent-context': `Carrier agent (${carrier.label}). Bids on container loads, signs bids with the address in this record, confirms pickups.`,
          'agent-endpoint[a2a]': `${urls.carriers}/carriers/${carrier.id}`,
          'freight-sizes': carrier.sizes,
          'hedera-account': carrier.hederaId,
        },
        live: {
          status: 'active',
          reputation: JSON.stringify({ jobs: 0, onTimeBps: 8000, disputes: 0 }),
        },
        datas: {
          'payment-preference': ERC7930_USDC_HEDERA,
          ...(await consent(carrier.account, name)),
        },
      },
    );
    await ensureSubname(
      fleet.address,
      carrier.id,
      carrier.account.address,
      zeroAddress,
      resolver,
      expiry,
    );

    const dns = dnsEncode(name);
    const grants = ['reputation', 'status'].map((key) =>
      encodeFunctionData({
        abi: ensResolverAbi,
        functionName: 'grantSetterRoles',
        args: [
          encodeFunctionData({
            abi: ensResolverAbi,
            functionName: 'setText',
            args: [dns, key, ''],
          }),
          broker.address,
        ],
      }),
    );
    await send(`let the broker edit only reputation and status of ${name}`, {
      address: resolver,
      abi: ensResolverAbi,
      functionName: 'multicall',
      args: [grants],
      account: owner,
      chain: sepolia,
    });
  }

  writeEnv({ ENS_PARENT_REGISTRY: parentRegistry.address, ENS_CARRIERS_REGISTRY: fleet.address });
  console.log(`\nDone. https://sepolia.app.ens.domains/${parentName}`);
  console.log(`Carriers registry ${fleet.address}. Set DIRECTORY_MODE=ens for the broker.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
