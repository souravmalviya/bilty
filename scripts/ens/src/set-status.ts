// Fleet owner controls for a carrier name: `status <id> active|suspended` sets the status record,
// `status <id> unregister` removes the subname from the fleet registry (a hard prune).
// Usage: npm run status -w @bilty/ens-scripts -- c2 suspended
import { createPublicClient, createWalletClient, http, type Address } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { sepolia } from 'viem/chains';
import { dnsEncode, ensRegistryAbi, ensResolverAbi, labelId } from '@bilty/shared';
import { optionalEnv, rawKey, requireEnv } from './env.js';

async function main(): Promise<void> {
  const [id, action] = process.argv.slice(2);
  if (!id || !action || !['active', 'suspended', 'unregister'].includes(action)) {
    throw new Error('Usage: set-status <c1|c2|c3> <active|suspended|unregister>');
  }
  const parent = requireEnv('ENS_PARENT_NAME');
  const registry = requireEnv('ENS_CARRIERS_REGISTRY') as Address;
  const owner = privateKeyToAccount(rawKey(requireEnv('ENS_OWNER_PRIVATE_KEY')));
  const transport = http(
    optionalEnv('SEPOLIA_RPC_URL') ?? 'https://ethereum-sepolia-rpc.publicnode.com',
  );
  const client = createPublicClient({ chain: sepolia, transport });
  const wallet = createWalletClient({ chain: sepolia, transport, account: owner });
  const name = `${id}.carriers.${parent}`;

  const hash =
    action === 'unregister'
      ? await wallet.writeContract({
          address: registry,
          abi: ensRegistryAbi,
          functionName: 'unregister',
          args: [labelId(id)],
        })
      : await wallet.writeContract({
          address: await client.readContract({
            address: registry,
            abi: ensRegistryAbi,
            functionName: 'getResolver',
            args: [id],
          }),
          abi: ensResolverAbi,
          functionName: 'setText',
          args: [dnsEncode(name), 'status', action],
        });
  const receipt = await client.waitForTransactionReceipt({ hash });
  console.log(`${name}: ${action} (${receipt.status}) https://sepolia.etherscan.io/tx/${hash}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
