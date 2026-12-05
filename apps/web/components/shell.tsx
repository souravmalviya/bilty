'use client';
// Top bar and footer.
import Link from 'next/link';
import { api } from '@/lib/api';
import { useLive, useRefreshing } from '@/lib/live';
import { ThemeToggle } from './theme-toggle';
import { NavLink, TruckIcon } from './ui';

export function TopBar() {
  const { connected } = useLive();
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
        <Link href="/" className="focus-ring mr-3 flex items-center gap-2 rounded-lg">
          <span className="grid size-8 place-items-center rounded-lg bg-saffron text-on-accent">
            <TruckIcon className="w-6" />
          </span>
          <span className="font-display text-lg font-extrabold tracking-tight">bilty</span>
        </Link>
        <nav className="hidden items-center sm:flex">
          <NavLink href="/">Loads</NavLink>
          <NavLink href="/broker">Broker P&amp;L</NavLink>
          <NavLink href="/agents">Agents</NavLink>
          <NavLink href="/developers">For agents</NavLink>
        </nav>
        <div className="ml-auto flex items-center gap-2 text-xs text-muted">
          <span
            className={`size-2 rounded-full ${connected ? 'bg-go animate-pulse-dot text-go' : 'bg-faint'}`}
          />
          <span className="hidden sm:inline">{connected ? 'Live' : 'Connecting'}</span>
          <span className="rounded-full px-2 py-0.5 ring-1 ring-line-2">Hedera testnet</span>
          <ThemeToggle />
        </div>
      </div>
      <nav className="flex items-center gap-1 overflow-x-auto border-t border-line/60 px-3 py-1 sm:hidden">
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
