'use client';
// One load on the board.
import Link from 'next/link';
import { findLane } from '@bilty/shared';
import { STATUS, timeAgo, usdc } from '@/lib/format';
import type { Shipment } from '@/lib/types';
import { RouteLine } from './route-line';
import { Pill } from './ui';

export function LoadCard({ shipment: s, now }: { shipment: Shipment; now: number }) {
  const status = STATUS[s.status];
  const lane = findLane(s.load.from, s.load.to);
  const prices = s.auction.bids.map((b) => BigInt(b.price));
  const best = prices.length ? prices.reduce((a, b) => (b < a ? b : a)) : null;
  const closes = s.auction.closesAt;
  const opened = s.auction.openedAt;
  const bidding = s.status === 'BIDDING' && closes && opened;
  const pct = bidding ? Math.min(100, Math.max(0, ((now - opened) / (closes - opened)) * 100)) : 0;

  return (
    <Link
      href={`/loads/${s.id}`}
      className="card focus-ring block animate-slide-in p-4 transition hover:border-line-2 hover:bg-panel-2"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="num text-xs text-faint">{s.id}</span>
        <Pill tone={status.tone} live={status.live}>
          {status.label}
        </Pill>
      </div>
      <p className="mt-2 font-display text-lg font-bold leading-tight tracking-tight">
        {lane?.fromName ?? s.load.from} <span className="text-faint">to</span>{' '}
        {lane?.toName ?? s.load.to}
      </p>
      <p className="mt-0.5 text-xs text-muted">
        {s.load.size} container &middot; {timeAgo(s.load.createdAt, now)}
      </p>
      <div className="mt-3">
        <RouteLine from={s.load.from} to={s.load.to} status={s.status} compact />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <div>
          <p className="text-faint">Budget</p>
          <p className="num text-sm text-text">{usdc(s.load.maxBudget)}</p>
        </div>
        <div>
          <p className="text-faint">Bids</p>
          <p className="num text-sm text-text">{s.auction.bids.length}</p>
        </div>
        <div>
          <p className="text-faint">{s.job ? 'Won by' : 'Best bid'}</p>
          <p className="num truncate text-sm text-text">
            {s.job ? s.job.carrierName.split('.')[0] : best !== null ? usdc(best) : '-'}
          </p>
        </div>
      </div>
      {bidding && (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/5">
          <div className="h-full bg-saffron transition-all" style={{ width: `${pct}%` }} />
        </div>
      )}
    </Link>
  );
}
