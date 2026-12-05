// Registers the broker as an agent in the ERC-8004 IdentityRegistry on Hedera testnet.
// The agentURI points at the broker's registration file, so run this after the broker is deployed.
// The new agent id is read from the ERC-721 Transfer event and written to BROKER_AGENT_ID in .env.
import {
  createPublicClient,
  createWalletClient,
  http,
  parseAbi,
  parseEventLogs,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { hederaTestnet } from 'viem/chains';
import { optionalEnv, requireEnv, writeEnv } from './env.js';
import { assertTestnet } from './hedera.js';

const abi = parseAbi([
  'function register(string agentURI) returns (uint256 agentId)',
  'event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)',
]);

async function main(): Promise<void> {
  assertTestnet();
  const existing = optionalEnv('BROKER_AGENT_ID');
  if (existing) {
    console.log(`Broker is already registered as agent ${existing}`);
    return;
  }
  const registry = requireEnv('ERC8004_IDENTITY_REGISTRY') as Hex;
  const agentURI = `${requireEnv('PUBLIC_BROKER_URL').replace(/\/$/, '')}/.well-known/agent-registration.json`;
  if (agentURI.includes('localhost')) {
    throw new Error(
      'PUBLIC_BROKER_URL is localhost. Deploy the broker first so the agentURI resolves.',
    );
  }

  const key = requireEnv('BROKER_PRIVATE_KEY') as Hex;
  const account = privateKeyToAccount(key.startsWith('0x') ? key : `0x${key}`);
  const transport = http(requireEnv('HEDERA_RPC_URL'));
  const publicClient = createPublicClient({ chain: hederaTestnet, transport });
  const wallet = createWalletClient({ chain: hederaTestnet, transport, account });

  const hash = await wallet.writeContract({
    address: registry,
    abi,
    functionName: 'register',
    args: [agentURI],
    gas: 600_000n,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error(`register reverted: ${hash}`);
  const minted = parseEventLogs({ abi, logs: receipt.logs, eventName: 'Transfer' }).find(
    (log) => log.args.to.toLowerCase() === account.address.toLowerCase(),
  );
  if (!minted) throw new Error('No Transfer event found in the receipt');
  const agentId = minted.args.tokenId.toString();
  writeEnv({ BROKER_AGENT_ID: agentId });
  console.log(`Registered broker as ERC-8004 agent ${agentId}`);
  console.log(`agentURI: ${agentURI}`);
  console.log(`tx: https://hashscan.io/testnet/transaction/${hash}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
