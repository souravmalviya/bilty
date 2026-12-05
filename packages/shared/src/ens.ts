// ENSv2 on Sepolia: contract interfaces, roles and record conventions used by the ENS setup
// script and by the broker at runtime. Signatures were checked against ensdomains/contracts-v2
// at commit 07e55a0, the deployment listed in the ENS docs and verified live on Sepolia.
import {
  concat,
  encodeAbiParameters,
  keccak256,
  parseAbi,
  stringToBytes,
  toHex,
  type Hex,
} from 'viem';

/** ENSv2 deployment from the ENS docs (docs.ens.domains/learn/deployments). Override via env. */
export const ENSV2_SEPOLIA = {
  ethRegistry: '0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4',
  ethRegistrar: '0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3',
  verifiableFactory: '0xda70306c98e97ece36f997a21368e53298572991',
  userRegistryImpl: '0x9bd8a88719068d09ecee662f36c0e3856708366a',
  permissionedResolverImpl: '0x115eb53f0c60696633855f90b138178fb40b2b2c',
  universalResolver: '0x24e1d8e068620b647ca097f961a61055f4f42d72',
  mockUsdc: '0x240b0316df57887dbbe58b586508b19e633a14aa',
} as const;

export const ensRegistryAbi = parseAbi([
  'function initialize((address account, uint256 roleBitmap)[] grants)',
  'function getSubregistry(string label) view returns (address)',
  'function getResolver(string label) view returns (address)',
  'function getExpiry(uint256 anyId) view returns (uint64)',
  'function getOwner(uint256 anyId) view returns (address)',
  'function register(string label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) returns (uint256 tokenId)',
  'function setSubregistry(uint256 anyId, address registry)',
  'function setResolver(uint256 anyId, address resolver)',
  'function unregister(uint256 anyId)',
  'event LabelRegistered(uint256 indexed tokenId, bytes32 indexed labelHash, string label, address owner, uint64 expiry, address indexed sender)',
  'event LabelUnregistered(uint256 indexed tokenId, address indexed sender)',
]);

export const ensResolverAbi = parseAbi([
  'function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)',
  'function setText(bytes name, string key, string value)',
  'function setAddress(bytes name, uint256 coinType, bytes addressBytes)',
  'function setData(bytes name, string key, bytes value)',
  'function grantSetterRoles(bytes setter, address account) returns (bool)',
  'function multicall(bytes[] calls) returns (bytes[] results)',
  'function resolve(bytes name, bytes data) view returns (bytes)',
]);

/** Resolver profile calls, ABI-encoded and passed to resolve(name, data). */
export const ensProfileAbi = parseAbi([
  'function text(bytes32 node, string key) view returns (string)',
  'function addr(bytes32 node, uint256 coinType) view returns (bytes)',
  'function data(bytes32 node, string key) view returns (bytes)',
]);

export const ensFactoryAbi = parseAbi([
  'function deployProxy(address implementation, uint256 salt, bytes data) returns (address proxy)',
  'function predictProxyAddress(address deployer, uint256 salt) view returns (address proxy)',
]);

export const ensRegistrarAbi = parseAbi([
  'function isAvailable(string label) view returns (bool)',
  'function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) pure returns (bytes32)',
  'function commit(bytes32 commitment)',
  'function commitmentAt(bytes32 commitment) view returns (uint64)',
  'function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)',
  'function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256)',
]);

/** Registry roles (RegistryRolesLib). The admin role of R is R << 128. */
export const REGISTRY_ROLES = {
  REGISTRAR: 1n << 0n,
  SET_PARENT: 1n << 8n,
  UNREGISTER: 1n << 12n,
  RENEW: 1n << 16n,
  SET_SUBREGISTRY: 1n << 20n,
  SET_RESOLVER: 1n << 24n,
  SET_URI: 1n << 36n,
} as const;

/** PermissionedResolver roles (PermissionedResolverLib). */
export const RESOLVER_ROLES = {
  SET_ADDRESS: 1n << 0n,
  SET_TEXT: 1n << 4n,
  SET_CONTENTHASH: 1n << 8n,
  SET_ABI: 1n << 12n,
  SET_INTERFACE: 1n << 16n,
  SET_NAME: 1n << 20n,
  SET_DATA: 1n << 24n,
} as const;

export const withAdmin = (roles: bigint) => roles | (roles << 128n);
export const allRoles = (roles: Record<string, bigint>) =>
  Object.values(roles).reduce((a, b) => a | b, 0n);

/** ENSIP-11 coin types: 60 for the default EVM address, 0x80000000 | 296 for Hedera testnet. */
export const COIN_TYPE_ETH = 60n;
export const COIN_TYPE_HEDERA_TESTNET = 0x80000000n | 296n;

/** ERC-7930 interoperable addresses (version 1, EIP-155 chain 296). */
export const ERC7930_ERC8004_REGISTRY_HEDERA =
  '0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e';
export const ERC7930_USDC_HEDERA = '0x00010000020128140000000000000000000000000000000000068cda';

/** ENSIP-25: links a name to its agent registry entry. */
export const agentRegistrationKey = (agentId: string | number) =>
  `agent-registration[${ERC7930_ERC8004_REGISTRY_HEDERA}][${agentId}]`;

/** Text keys the broker reads for each carrier. */
export const CARRIER_TEXT_KEYS = [
  'description',
  'agent-context',
  'agent-endpoint[a2a]',
  'status',
  'reputation',
  'freight-sizes',
  'hedera-account',
] as const;

/** ENSIP-28 consent: the listed account signs that it belongs to the name. */
export const ENSIP28_DOMAIN = {
  name: 'ENS Name Owned Accounts',
  version: '1',
  chainId: 11_155_111,
} as const;
export const ENSIP28_TYPES = {
  Consent: [
    { name: 'node', type: 'bytes32' },
    { name: 'accountChainId', type: 'uint256' },
    { name: 'account', type: 'address' },
    { name: 'expiresAt', type: 'uint256' },
  ],
} as const;

export function encodeConsentRecord(expiresAt: bigint, signature: Hex): Hex {
  return encodeAbiParameters([{ type: 'uint256' }, { type: 'bytes' }], [expiresAt, signature]);
}

export function encodeAccountsRecord(account: Hex): Hex {
  return encodeAbiParameters([{ type: 'address' }], [account]);
}

/** DNS wire format of a name, as ENSv2 setters and resolve() expect. */
export function dnsEncode(name: string): Hex {
  const labels = name.split('.').filter(Boolean);
  const parts = labels.map((label) => {
    const bytes = stringToBytes(label);
    if (bytes.length > 255) throw new Error(`Label too long: ${label}`);
    return concat([toHex(bytes.length, { size: 1 }), toHex(bytes)]);
  });
  return concat([...parts, '0x00']);
}

/** Registry id of a label: uint256(keccak256(label)). */
export const labelId = (label: string) => BigInt(keccak256(toHex(label)));

/** Deterministic factory salt for one of Bilty's ENS contracts. */
export const ensSalt = (purpose: string) => BigInt(keccak256(toHex(`bilty:${purpose}`)));
