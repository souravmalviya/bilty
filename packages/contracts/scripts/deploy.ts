// Deploys BiltyEscrow to Hedera testnet with the broker account as its broker, then associates
// the contract with USDC so it can hold it. Writes ESCROW_ADDRESS into the root .env.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from 'dotenv';
import {
  createPublicClient,
  createWalletClient,
  http,
  type Abi,
  type Address,
  type Hex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { hederaTestnet } from 'viem/chains';

const ENV_PATH = fileURLToPath(new URL('../../../.env', import.meta.url));
config({ path: ENV_PATH, quiet: true });

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is missing in .env`);
  return value;
}

function writeEnv(key: string, value: string): void {
  const text = readFileSync(ENV_PATH, 'utf8');
  const pattern = new RegExp(`^${key}=.*$`, 'm');
  const line = `${key}=${value}`;
  writeFileSync(
    ENV_PATH,
    pattern.test(text) ? text.replace(pattern, () => line) : `${text.trimEnd()}\n${line}\n`,
  );
}

/** Hedera entity id 0.0.N to its long-zero EVM address. */
function entityToEvm(id: string): Address {
  const num = BigInt(id.split('.').at(-1) ?? '0');
  return `0x${num.toString(16).padStart(40, '0')}`;
}

async function main(): Promise<void> {
  if (requireEnv('HEDERA_NETWORK') !== 'testnet') throw new Error('HEDERA_NETWORK must be testnet');
  const artifact = JSON.parse(
    readFileSync(new URL('../out/BiltyEscrow.json', import.meta.url), 'utf8'),
  ) as {
    abi: Abi;
    bytecode: Hex;
  };

  const transport = http(requireEnv('HEDERA_RPC_URL'));
  const account = privateKeyToAccount(requireEnv('BROKER_PRIVATE_KEY') as Hex);
  const publicClient = createPublicClient({ chain: hederaTestnet, transport });
  const wallet = createWalletClient({ chain: hederaTestnet, transport, account });
  const usdc = entityToEvm(requireEnv('USDC_TOKEN_ID'));

  console.log(`Deploying BiltyEscrow from broker ${account.address} (USDC ${usdc})`);
  const deployHash = await wallet.deployContract({
    abi: artifact.abi,
    bytecode: artifact.bytecode,
    args: [usdc, account.address],
    gas: 3_000_000n,
  });
  const deployed = await publicClient.waitForTransactionReceipt({ hash: deployHash });
  const address = deployed.contractAddress;
  if (deployed.status !== 'success' || !address) throw new Error(`Deploy failed: ${deployHash}`);
  writeEnv('ESCROW_ADDRESS', address);
  console.log(`BiltyEscrow: ${address}  https://hashscan.io/testnet/contract/${address}`);

  const associateHash = await wallet.writeContract({
    address,
    abi: artifact.abi,
    functionName: 'associateUsdc',
    gas: 1_000_000n,
  });
  const associated = await publicClient.waitForTransactionReceipt({ hash: associateHash });
  if (associated.status !== 'success') throw new Error(`associateUsdc failed: ${associateHash}`);
  console.log(`USDC associated: https://hashscan.io/testnet/transaction/${associateHash}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
