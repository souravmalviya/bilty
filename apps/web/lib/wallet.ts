'use client';
// Browser wallet (MetaMask) actions on Hedera testnet: the receiver signs proof of delivery and a
// shipper can fund escrow from its own wallet. viem talks to the wallet; no extra wallet library.
import {
  createPublicClient,
  createWalletClient,
  custom,
  erc20Abi,
  http,
  type Address,
  type Hex,
} from 'viem';
import { hederaTestnet } from 'viem/chains';
import { biltyEscrowAbi, escrowDomain, POD_TYPES } from '@bilty/shared';

interface Eip1193 {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: () => void) => void;
  removeListener?: (event: string, listener: () => void) => void;
}

declare global {
  interface Window {
    ethereum?: Eip1193;
  }
}

export function hasWallet(): boolean {
  return typeof window !== 'undefined' && Boolean(window.ethereum);
}

function provider(): Eip1193 {
  if (!window.ethereum)
    throw new Error('No browser wallet found. Install MetaMask or use the demo button.');
  return window.ethereum;
}

export async function connectWallet(): Promise<Address> {
  const accounts = (await provider().request({ method: 'eth_requestAccounts' })) as Address[];
  if (!accounts[0]) throw new Error('No account selected');
  return accounts[0];
}

export interface WalletInfo {
  address: Address | null;
  onHedera: boolean;
}

/** The connected account and network, without prompting the user. */
export async function readWallet(): Promise<WalletInfo> {
  if (!hasWallet()) return { address: null, onHedera: false };
  const [accounts, chainId] = await Promise.all([
    provider().request({ method: 'eth_accounts' }) as Promise<Address[]>,
    provider().request({ method: 'eth_chainId' }) as Promise<string>,
  ]);
  return { address: accounts[0] ?? null, onHedera: parseInt(chainId, 16) === hederaTestnet.id };
}

/** Calls the listener when the user switches account or network in the wallet. */
export function onWalletChange(listener: () => void): () => void {
  const eth = typeof window === 'undefined' ? undefined : window.ethereum;
  if (!eth?.on) return () => undefined;
  eth.on('accountsChanged', listener);
  eth.on('chainChanged', listener);
  return () => {
    eth.removeListener?.('accountsChanged', listener);
    eth.removeListener?.('chainChanged', listener);
  };
}

/** Switches the wallet to Hedera testnet (chain 296), adding the network if needed. */
export async function switchToHederaTestnet(): Promise<void> {
  try {
    await provider().request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0x128' }],
    });
  } catch {
    await provider().request({
      method: 'wallet_addEthereumChain',
      params: [
        {
          chainId: '0x128',
          chainName: 'Hedera Testnet',
          nativeCurrency: { name: 'HBAR', symbol: 'HBAR', decimals: 18 },
          rpcUrls: ['https://testnet.hashio.io/api'],
          blockExplorerUrls: ['https://hashscan.io/testnet'],
        },
      ],
    });
  }
}

function wallet(account: Address) {
  return createWalletClient({ account, chain: hederaTestnet, transport: custom(provider()) });
}

const reader = createPublicClient({
  chain: hederaTestnet,
  transport: http('https://testnet.hashio.io/api'),
});

export async function signProofOfDelivery(args: {
  account: Address;
  escrow: Address;
  jobIdHex: Hex;
  containerNo: string;
  deliveredAt: number;
}): Promise<Hex> {
  await switchToHederaTestnet();
  return wallet(args.account).signTypedData({
    account: args.account,
    domain: escrowDomain(args.escrow),
    types: POD_TYPES,
    primaryType: 'ProofOfDelivery',
    message: {
      jobId: args.jobIdHex,
      containerNo: args.containerNo,
      deliveredAt: BigInt(args.deliveredAt),
    },
  });
}

/** Approves USDC for the escrow and funds the job from the connected wallet. */
export async function fundFromWallet(args: {
  account: Address;
  usdc: Address;
  escrow: Address;
  jobIdHex: Hex;
  total: bigint;
}): Promise<Hex> {
  await switchToHederaTestnet();
  const w = wallet(args.account);
  const approveHash = await w.writeContract({
    address: args.usdc,
    abi: erc20Abi,
    functionName: 'approve',
    args: [args.escrow, args.total],
    gas: 1_000_000n,
  });
  await reader.waitForTransactionReceipt({ hash: approveHash });
  const fundHash = await w.writeContract({
    address: args.escrow,
    abi: biltyEscrowAbi,
    functionName: 'fund',
    args: [args.jobIdHex],
    gas: 1_000_000n,
  });
  const receipt = await reader.waitForTransactionReceipt({ hash: fundHash });
  if (receipt.status !== 'success') throw new Error('Funding reverted on-chain');
  return fundHash;
}
