'use client';
// Connect wallet for the top bar: MetaMask on Hedera testnet. Funding escrow from a wallet and
// signing proof of delivery use the same wallet, so connecting here is optional.
import { useEffect, useState } from 'react';
import { shortAddress } from '@/lib/format';
import {
  connectWallet,
  hasWallet,
  onWalletChange,
  readWallet,
  switchToHederaTestnet,
  type WalletInfo,
} from '@/lib/wallet';

const PILL = 'focus-ring inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs';

export function WalletButton() {
  const [info, setInfo] = useState<WalletInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () =>
      void readWallet()
        .then(setInfo)
        .catch(() => setInfo({ address: null, onHedera: false }));
    refresh();
    return onWalletChange(refresh);
  }, []);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setInfo(await readWallet());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // Server render and first paint: a quiet placeholder of the same size.
  if (!info) return <span className={`${PILL} w-[118px] ring-1 ring-line-2`} aria-hidden />;

  if (info.address && info.onHedera) {
    return (
      <a
        href={`https://hashscan.io/testnet/account/${info.address}`}
        target="_blank"
        rel="noreferrer"
        title="Wallet connected on Hedera testnet. Open on HashScan."
        className={`${PILL} num text-text ring-1 ring-line-2 hover:bg-tint/5`}
      >
        <span className="size-1.5 rounded-full bg-go" />
        {shortAddress(info.address)}
      </a>
    );
  }

  if (info.address) {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={() => void run(switchToHederaTestnet)}
        title={error ?? 'Your wallet is on another network.'}
        className={`${PILL} font-medium text-warn ring-1 ring-warn/40 hover:bg-warn/10`}
      >
        {busy ? 'Switching' : 'Switch to Hedera'}
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() =>
        hasWallet()
          ? void run(async () => {
              await connectWallet();
              await switchToHederaTestnet();
            })
          : window.open('https://metamask.io/download/', '_blank', 'noopener')
      }
      title={error ?? (hasWallet() ? 'Connect MetaMask on Hedera testnet' : 'Install MetaMask')}
      className={`${PILL} bg-saffron font-semibold text-on-accent hover:bg-saffron-2 disabled:opacity-60`}
    >
      {busy ? 'Connecting' : 'Connect wallet'}
    </button>
  );
}
