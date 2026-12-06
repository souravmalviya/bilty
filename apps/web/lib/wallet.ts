'use client';
// Browser wallets on Hedera testnet: the receiver signs proof of delivery and a shipper can fund
// escrow from its own wallet. Wallets are found through EIP-6963, so with several extensions
// installed (MetaMask and Phantom, say) each one is addressed directly, and no wallet is touched
// until the user acts. viem talks to the wallet; no extra wallet library.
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

interface Announcement {
  info: { uuid: string; name: string; icon: string; rdns: string };
  provider: Eip1193;
}

export interface WalletOption {
  id: string;
  name: string;
  icon: string;
}

export interface WalletState {
  /** Discovery has run (browser only). */
  ready: boolean;
  wallets: WalletOption[];
  connected: WalletOption | null;
  address: Address | null;
  onHedera: boolean;
}

const METAMASK = 'io.metamask';
const SAVED_KEY = 'bilty-wallet';
const HEDERA_CHAIN = '0x128';
const NO_ANSWER = 'The wallet did not answer. Open the wallet extension and try again.';

const providers = new Map<string, Eip1193>();
const subscribers = new Set<() => void>();
const serverState: WalletState = {
  ready: false,
  wallets: [],
  connected: null,
  address: null,
  onHedera: false,
};
let state: WalletState = serverState;
let active: { id: string; provider: Eip1193; detach: () => void } | null = null;
let started = false;

function update(change: Partial<WalletState>) {
  state = { ...state, ...change };
  subscribers.forEach((listener) => listener());
}

function savedWallet(): string | null {
  try {
    return localStorage.getItem(SAVED_KEY);
  } catch {
    return null;
  }
}

function saveWallet(id: string | null) {
  try {
    if (id) localStorage.setItem(SAVED_KEY, id);
    else localStorage.removeItem(SAVED_KEY);
  } catch {
    // Storage can be blocked; the wallet then just is not restored on the next visit.
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(NO_ANSWER)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        // Pass wallet errors through untouched: they are often plain { code, message } objects.
        reject(error as Error);
      },
    );
  });
}

class UnsupportedChainError extends Error {}

function errorCode(error: unknown): number | undefined {
  const e = error as { code?: number; data?: { originalError?: { code?: number } } };
  return e?.code ?? e?.data?.originalError?.code;
}

function addWallet(option: WalletOption, provider: Eip1193) {
  providers.set(option.id, provider);
  const wallets = [...state.wallets.filter((w) => w.id !== option.id), option].sort(
    (a, b) => Number(b.id === METAMASK) - Number(a.id === METAMASK),
  );
  update({ wallets });
  // Restore the wallet chosen on an earlier visit. eth_accounts never opens a prompt.
  if (option.id === savedWallet() && !active) void attach(option.id, false).catch(() => null);
}

/** Starts wallet discovery once, in the browser. Never prompts a wallet. */
function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('eip6963:announceProvider', (event) => {
    const detail = (event as CustomEvent<Announcement>).detail;
    if (!detail?.info?.rdns || !detail.provider) return;
    addWallet(
      { id: detail.info.rdns, name: detail.info.name, icon: detail.info.icon },
      detail.provider,
    );
  });
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  setTimeout(() => {
    // A wallet without EIP-6963 only exposes window.ethereum: offer it, but only call it on a click.
    if (providers.size === 0 && window.ethereum) {
      addWallet({ id: 'injected', name: 'Browser wallet', icon: '' }, window.ethereum);
    }
    update({ ready: true });
  }, 300);
}

export function subscribeWallet(listener: () => void): () => void {
  start();
  subscribers.add(listener);
  return () => subscribers.delete(listener);
}

export const getWalletState = (): WalletState => state;
export const getServerWalletState = (): WalletState => serverState;

function forget() {
  active?.detach();
  active = null;
  saveWallet(null);
  update({ connected: null, address: null, onHedera: false });
}

async function refresh(id: string, provider: Eip1193): Promise<void> {
  const [accounts, chainId] = await Promise.all([
    withTimeout(provider.request({ method: 'eth_accounts' }) as Promise<Address[]>, 10_000),
    withTimeout(provider.request({ method: 'eth_chainId' }) as Promise<string>, 10_000),
  ]);
  const address = accounts[0] ?? null;
  if (!address) return forget();
  update({
    connected: state.wallets.find((w) => w.id === id) ?? null,
    address,
    onHedera: parseInt(chainId, 16) === hederaTestnet.id,
  });
}

async function attach(id: string, prompt: boolean): Promise<Address | null> {
  const provider = providers.get(id);
  if (!provider) throw new Error('That wallet is not available in this browser.');
  const accounts = (await withTimeout(
    provider.request({ method: prompt ? 'eth_requestAccounts' : 'eth_accounts' }),
    prompt ? 120_000 : 10_000,
  )) as Address[];
  if (!accounts[0]) {
    if (prompt) throw new Error('No account was selected in the wallet.');
    return null;
  }
  active?.detach();
  const onChange = () => void refresh(id, provider).catch(() => null);
  provider.on?.('accountsChanged', onChange);
  provider.on?.('chainChanged', onChange);
  active = {
    id,
    provider,
    detach: () => {
      provider.removeListener?.('accountsChanged', onChange);
      provider.removeListener?.('chainChanged', onChange);
    },
  };
  saveWallet(id);
  await refresh(id, provider);
  return accounts[0];
}

function preferredId(): string | undefined {
  if (active) return active.id;
  if (providers.has(METAMASK)) return METAMASK;
  return state.wallets[0]?.id;
}

/** Whether any wallet is installed. Safe to call while rendering: it never starts discovery. */
export function hasWallet(): boolean {
  if (typeof window === 'undefined') return false;
  return providers.size > 0 || Boolean(window.ethereum);
}

/** Connects a wallet (the given one, the one already connected, or MetaMask first) on Hedera. */
export async function connect(id?: string): Promise<Address> {
  start();
  const chosen = id ?? preferredId();
  if (!chosen) throw new Error('No browser wallet found. Install MetaMask or use the demo button.');
  const address =
    active?.id === chosen && state.address ? state.address : await attach(chosen, true);
  if (!address) throw new Error('No account was selected in the wallet.');
  try {
    await switchToHederaTestnet();
  } catch (error) {
    // A wallet that cannot use Hedera at all is let go, so the user can pick another one.
    if (error instanceof UnsupportedChainError) forget();
    throw error;
  }
  return address;
}

/** Kept for existing callers: connect the preferred wallet and return its address. */
export const connectWallet = (): Promise<Address> => connect();

/** Forgets the wallet on this site (and revokes the permission where the wallet supports it). */
export async function disconnect(): Promise<void> {
  const provider = active?.provider;
  forget();
  await provider
    ?.request({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] })
    .catch(() => null);
}

function provider(): Eip1193 {
  start();
  const id = preferredId();
  const found = (id && providers.get(id)) || window.ethereum;
  if (!found) throw new Error('No browser wallet found. Install MetaMask or use the demo button.');
  return found;
}

/** Switches the wallet to Hedera testnet (chain 296), adding the network if needed. */
export async function switchToHederaTestnet(): Promise<void> {
  const p = provider();
  const name = state.connected?.name ?? 'This wallet';
  try {
    await withTimeout(
      p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: HEDERA_CHAIN }] }),
      120_000,
    );
  } catch (error) {
    if (errorCode(error) === 4001)
      throw new Error('The network switch was rejected in the wallet.', { cause: error });
    if ((error as Error).message === NO_ANSWER) throw error;
    try {
      await withTimeout(
        p.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: HEDERA_CHAIN,
              chainName: 'Hedera Testnet',
              nativeCurrency: { name: 'HBAR', symbol: 'HBAR', decimals: 18 },
              rpcUrls: ['https://testnet.hashio.io/api'],
              blockExplorerUrls: ['https://hashscan.io/testnet'],
            },
          ],
        }),
        120_000,
      );
    } catch (addError) {
      if (errorCode(addError) === 4001)
        throw new Error('Adding Hedera testnet was rejected.', { cause: addError });
      if ((addError as Error).message === NO_ANSWER) throw addError;
      throw new UnsupportedChainError(
        `${name} cannot use Hedera testnet. Connect MetaMask instead.`,
        {
          cause: addError,
        },
      );
    }
  }
  if (active) await refresh(active.id, active.provider).catch(() => null);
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
