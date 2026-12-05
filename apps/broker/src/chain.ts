// BiltyEscrow and USDC calls on Hedera testnet through the JSON-RPC relay, using viem.
// The broker key creates jobs and confirms pickups. In demo mode the demo shipper funds jobs
// and a demo receiver key can sign proof of delivery; both are clearly labelled in the UI.
// In preview mode (local UI checks only) no transaction is sent: calls return a made-up hash.
import { randomBytes } from 'node:crypto';
import {
  createPublicClient,
  createWalletClient,
  erc20Abi,
  http,
  type Address,
  type Hex,
  type PrivateKeyAccount,
} from 'viem';
import { hederaTestnet } from 'viem/chains';
import { biltyEscrowAbi, escrowDomain, POD_TYPES } from '@bilty/shared';
import { config } from './config.js';
import { gasMeter } from './hedera.js';

const transport = http(config.HEDERA_RPC_URL, { retryCount: 3, timeout: 60_000 });
export const publicClient = createPublicClient({ chain: hederaTestnet, transport });

function walletFor(account: PrivateKeyAccount) {
  return createWalletClient({ chain: hederaTestnet, transport, account });
}

const brokerWallet = walletFor(config.brokerAccount);

/** Preview mode only: a stand-in escrow address, so delivery signatures can still be made and checked. */
const PREVIEW_ESCROW: Address = '0x00000000000000000000000000000000b1170000';

/** Preview mode: no chain call, a short pause and a made-up transaction hash. */
async function simulated(label: string): Promise<Hex> {
  await new Promise((resolve) => setTimeout(resolve, 1_200));
  console.log(`[preview] ${label} simulated, nothing sent to Hedera`);
  return `0x${randomBytes(32).toString('hex')}`;
}

export function escrowAddress(): Address {
  if (config.escrowAddress) return config.escrowAddress;
  if (config.PREVIEW_MODE) return PREVIEW_ESCROW;
  throw new Error('ESCROW_ADDRESS is not set. Deploy BiltyEscrow first.');
}

async function confirmed(hash: Hex, label: string, meter: boolean): Promise<Hex> {
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (meter) gasMeter.trackEvm(hash);
  if (receipt.status !== 'success') throw new Error(`${label} reverted: ${hash}`);
  return hash;
}

export async function createJob(args: {
  jobIdHex: Hex;
  shipper: Address;
  carrier: Address;
  receiver: Address;
  amount: bigint;
  fee: bigint;
  pickupDeadline: number;
}): Promise<Hex> {
  if (config.PREVIEW_MODE) return simulated('createJob');
  const hash = await brokerWallet.writeContract({
    address: escrowAddress(),
    abi: biltyEscrowAbi,
    functionName: 'createJob',
    args: [
      args.jobIdHex,
      args.shipper,
      args.carrier,
      args.receiver,
      args.amount,
      args.fee,
      BigInt(args.pickupDeadline),
    ],
    gas: 500_000n,
  });
  return confirmed(hash, 'createJob', true);
}

export async function confirmPickup(jobIdHex: Hex): Promise<Hex> {
  if (config.PREVIEW_MODE) return simulated('confirmPickup');
  const hash = await brokerWallet.writeContract({
    address: escrowAddress(),
    abi: biltyEscrowAbi,
    functionName: 'confirmPickup',
    args: [jobIdHex],
    gas: 800_000n,
  });
  return confirmed(hash, 'confirmPickup', true);
}

export async function confirmDelivery(args: {
  jobIdHex: Hex;
  containerNo: string;
  deliveredAt: number;
  signature: Hex;
}): Promise<Hex> {
  if (config.PREVIEW_MODE) return simulated('confirmDelivery');
  const hash = await brokerWallet.writeContract({
    address: escrowAddress(),
    abi: biltyEscrowAbi,
    functionName: 'confirmDelivery',
    args: [args.jobIdHex, args.containerNo, BigInt(args.deliveredAt), args.signature],
    gas: 1_000_000n,
  });
  return confirmed(hash, 'confirmDelivery', true);
}

export async function refund(jobIdHex: Hex): Promise<Hex> {
  if (config.PREVIEW_MODE) return simulated('refund');
  const hash = await brokerWallet.writeContract({
    address: escrowAddress(),
    abi: biltyEscrowAbi,
    functionName: 'refund',
    args: [jobIdHex],
    gas: 800_000n,
  });
  return confirmed(hash, 'refund', true);
}

/** Demo shipper: approve USDC for the escrow, then fund the job. Returns the fund transaction. */
export async function demoFund(jobIdHex: Hex, total: bigint): Promise<Hex> {
  if (!config.shipperAccount) throw new Error('SHIPPER_PRIVATE_KEY is not set');
  if (config.PREVIEW_MODE) return simulated(`fund ${total} USDC units`);
  const shipper = walletFor(config.shipperAccount);
  const allowance = await publicClient.readContract({
    address: config.usdcAddress,
    abi: erc20Abi,
    functionName: 'allowance',
    args: [config.shipperAccount.address, escrowAddress()],
  });
  if (allowance < total) {
    const approveHash = await shipper.writeContract({
      address: config.usdcAddress,
      abi: erc20Abi,
      functionName: 'approve',
      args: [escrowAddress(), total],
      gas: 1_000_000n,
    });
    await confirmed(approveHash, 'approve', false);
  }
  const hash = await shipper.writeContract({
    address: escrowAddress(),
    abi: biltyEscrowAbi,
    functionName: 'fund',
    args: [jobIdHex],
    gas: 1_000_000n,
  });
  return confirmed(hash, 'fund', false);
}

/** Demo receiver: signs proof of delivery with the demo receiver key. */
export async function demoSignPod(args: {
  jobIdHex: Hex;
  containerNo: string;
  deliveredAt: number;
}): Promise<Hex> {
  if (!config.receiverAccount) throw new Error('RECEIVER_PRIVATE_KEY is not set');
  return config.receiverAccount.signTypedData({
    domain: escrowDomain(escrowAddress()),
    types: POD_TYPES,
    primaryType: 'ProofOfDelivery',
    message: {
      jobId: args.jobIdHex,
      containerNo: args.containerNo,
      deliveredAt: BigInt(args.deliveredAt),
    },
  });
}

export const ESCROW_STATUS = [
  'None',
  'Created',
  'Funded',
  'PickedUp',
  'Completed',
  'Refunded',
  'Disputed',
  'Resolved',
] as const;

/** The job's status inside BiltyEscrow, by name. */
export async function escrowStatus(jobIdHex: Hex): Promise<(typeof ESCROW_STATUS)[number]> {
  if (config.PREVIEW_MODE) return 'Funded';
  const job = await publicClient.readContract({
    address: escrowAddress(),
    abi: biltyEscrowAbi,
    functionName: 'getJob',
    args: [jobIdHex],
  });
  return ESCROW_STATUS[job.status] ?? 'None';
}

export async function usdcBalance(address: Address): Promise<bigint> {
  return publicClient.readContract({
    address: config.usdcAddress,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [address],
  });
}
