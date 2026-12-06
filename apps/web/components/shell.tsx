'use client';
// Top bar and footer.
import Link from 'next/link';
import { api } from '@/lib/api';
import { useLive, useRefreshing } from '@/lib/live';
import { ThemeToggle } from './theme-toggle';
import { BiltyMark, NavLink } from './ui';
import { WalletButton } from './wallet-button';

export function TopBar() {
  const { connected, waking } = useLive();
  const config = useRefreshing(api.config, 300_000).data;
  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-ink/80 backdrop-blur">
      {config?.preview && (
        <div className="bg-warn px-4 py-1.5 text-center text-xs font-medium text-on-accent">
          Preview mode: the chain is simulated for a UI check. Nothing is sent to Hedera or ENS, and
          HashScan links will not resolve.
        </div>
      )}
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-6">
        <Link
          href="/"
          aria-label="Bilty home"
          className="focus-ring mr-3 flex items-center gap-2 rounded-lg"
        >
          <BiltyMark className="h-7 w-auto text-text" />
          <span className="font-display text-xl font-extrabold tracking-tight">Bilty</span>
        </Link>
        <nav className="hidden items-center md:flex">
          <NavLink href="/">Loads</NavLink>
          <NavLink href="/broker">Broker P&amp;L</NavLink>
          <NavLink href="/agents">Agents</NavLink>
          <NavLink href="/developers">For agents</NavLink>
        </nav>
        <div className="ml-auto flex items-center gap-2 text-xs text-muted">
          <span
            className="flex items-center gap-2"
            title={
              connected
                ? 'Live feed from the broker agent'
                : 'The broker runs on a free plan that sleeps when idle. Waking it takes up to a minute; this page reconnects by itself.'
            }
          >
            <span
              className={`size-2 rounded-full ${
                connected
                  ? 'bg-go animate-pulse-dot text-go'
                  : waking
                    ? 'bg-warn animate-pulse-dot text-warn'
                    : 'bg-faint'
              }`}
            />
            <span className="hidden lg:inline">
              {connected ? 'Live' : waking ? 'Waking broker' : 'Connecting'}
            </span>
          </span>
          <span className="hidden rounded-full px-2 py-0.5 ring-1 ring-line-2 lg:inline">
            Hedera testnet
          </span>
          <WalletButton />
          <ThemeToggle />
        </div>
      </div>
      <nav className="flex items-center gap-1 overflow-x-auto border-t border-line/60 px-3 py-1 md:hidden">
        <NavLink href="/">Loads</NavLink>
        <NavLink href="/broker">P&amp;L</NavLink>
        <NavLink href="/agents">Agents</NavLink>
        <NavLink href="/developers">For agents</NavLink>
      </nav>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="mx-auto mt-16 max-w-6xl px-4 pb-10 text-xs text-faint sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
        <p>
          Bilty: freight brokering run by agents. Testnets only. A <em>bilty</em> is the lorry
          receipt every truckload in India moves on.
        </p>
        <p>ETHGlobal Agentic Markets 2026</p>
      </div>
    </footer>
  );
}
