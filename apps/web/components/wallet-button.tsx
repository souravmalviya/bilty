'use client';
// Connect wallet for the top bar. With several wallet extensions installed, the user picks one
// (MetaMask first: it supports Hedera testnet). Nothing talks to a wallet until a click, except a
// silent check of the wallet chosen on an earlier visit.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { shortAddress } from '@/lib/format';
import {
  connect,
  disconnect,
  getServerWalletState,
  getWalletState,
  subscribeWallet,
  switchToHederaTestnet,
  type WalletOption,
} from '@/lib/wallet';

const PILL = 'focus-ring inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs';
const MENU =
  'absolute right-0 top-9 z-40 w-64 rounded-xl bg-panel p-1.5 text-sm shadow-xl ring-1 ring-line-2';
const ITEM =
  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-text hover:bg-tint/5';

function WalletIcon({ wallet }: { wallet: WalletOption }) {
  // Wallets announce their icon as a data URI.
  return wallet.icon ? (
    <img src={wallet.icon} alt="" className="size-5 rounded" />
  ) : (
    <span className="size-5 rounded bg-line-2" />
  );
}

export function WalletButton() {
  const wallet = useSyncExternalStore(subscribeWallet, getWalletState, getServerWalletState);
  const [menu, setMenu] = useState<'pick' | 'account' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setMenu(null);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 8_000);
    return () => clearTimeout(timer);
  }, [error]);

  async function run(label: string, action: () => Promise<unknown>) {
    setMenu(null);
    setError(null);
    setBusy(label);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function onConnect() {
    if (!wallet.ready) return;
    if (wallet.wallets.length === 0) {
      window.open('https://metamask.io/download/', '_blank', 'noopener');
    } else if (wallet.wallets.length === 1) {
      void run('Connecting', () => connect(wallet.wallets[0]!.id));
    } else {
      setError(null);
      setMenu(menu === 'pick' ? null : 'pick');
    }
  }

  let button;
  if (busy) {
    button = (
      <span className={`${PILL} text-muted ring-1 ring-line-2`}>
        <span className="size-1.5 animate-pulse-dot rounded-full bg-warn text-warn" />
        {busy}
      </span>
    );
  } else if (wallet.address && wallet.onHedera) {
    button = (
      <button
        type="button"
        onClick={() => setMenu(menu === 'account' ? null : 'account')}
        aria-expanded={menu === 'account'}
        className={`${PILL} num text-text ring-1 ring-line-2 hover:bg-tint/5`}
      >
        <span className="size-1.5 rounded-full bg-go" />
        {shortAddress(wallet.address)}
      </button>
    );
  } else if (wallet.address) {
    button = (
      <span className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => void run('Switching', switchToHederaTestnet)}
          className={`${PILL} font-medium text-warn ring-1 ring-warn/40 hover:bg-warn/10`}
        >
          Switch to Hedera
        </button>
        <button
          type="button"
          aria-label="Disconnect wallet"
          title="Disconnect wallet"
          onClick={() => void run('Disconnecting', disconnect)}
          className="focus-ring grid size-7 place-items-center rounded-full text-muted ring-1 ring-line-2 hover:bg-tint/5 hover:text-text"
        >
          &times;
        </button>
      </span>
    );
  } else {
    button = (
      <button
        type="button"
        onClick={onConnect}
        aria-expanded={menu === 'pick'}
        className={`${PILL} bg-saffron font-semibold text-on-accent hover:bg-saffron-2`}
      >
        Connect wallet
      </button>
    );
  }

  return (
    <div ref={box} className="relative">
      {button}

      {menu === 'pick' && (
        <div className={MENU} role="menu">
          <p className="px-2.5 pb-1 pt-1.5 text-xs text-faint">Choose a wallet</p>
          {wallet.wallets.map((w) => (
            <button
              key={w.id}
              type="button"
              role="menuitem"
              className={ITEM}
              onClick={() => void run('Connecting', () => connect(w.id))}
            >
              <WalletIcon wallet={w} />
              <span className="flex-1">{w.name}</span>
              {w.id === 'io.metamask' && <span className="text-[10px] text-go">Hedera ready</span>}
            </button>
          ))}
        </div>
      )}

      {menu === 'account' && wallet.address && (
        <div className={MENU} role="menu">
          <div className="flex items-center gap-2.5 px-2.5 py-2">
            {wallet.connected && <WalletIcon wallet={wallet.connected} />}
            <div className="min-w-0">
              <p className="text-xs text-faint">
                {wallet.connected?.name ?? 'Wallet'} on Hedera testnet
              </p>
              <p className="num truncate text-xs">{wallet.address}</p>
            </div>
          </div>
          <a
            role="menuitem"
            href={`https://hashscan.io/testnet/account/${wallet.address}`}
            target="_blank"
            rel="noreferrer"
            className={ITEM}
          >
            View on HashScan
          </a>
          <button
            type="button"
            role="menuitem"
            className={`${ITEM} text-stop`}
            onClick={() => void run('Disconnecting', disconnect)}
          >
            Disconnect
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="absolute right-0 top-9 z-40 w-64 rounded-xl bg-panel p-3 text-xs text-stop shadow-xl ring-1 ring-stop/30"
        >
          {error}
          <button
            type="button"
            onClick={() => setError(null)}
            className="mt-2 block text-muted hover:text-text"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
