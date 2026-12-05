// BiltyEscrow and USDC calls on Hedera testnet through the JSON-RPC relay, using viem.
// The broker key creates jobs and confirms pickups. In demo mode the demo shipper funds jobs
// and a demo receiver key can sign proof of delivery; both are clearly labelled in the UI.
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

export function escrowAddress(): Address {
  if (!config.escrowAddress)
    throw new Error('ESCROW_ADDRESS is not set. Deploy BiltyEscrow first.');
  return config.escrowAddress;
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

export async function escrowJob(jobIdHex: Hex) {
  const job = await publicClient.readContract({
    address: escrowAddress(),
    abi: biltyEscrowAbi,
    functionName: 'getJob',
    args: [jobIdHex],
  });
  return { ...job, statusName: ESCROW_STATUS[job.status] ?? 'None' };
}

export async function usdcBalance(address: Address): Promise<bigint> {
  return publicClient.readContract({
    address: config.usdcAddress,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [address],
  });
}
