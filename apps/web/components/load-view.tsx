'use client';
// One load: live auction, the bilty receipt, next action and the full public log.
import { findLane } from '@bilty/shared';
import { api } from '@/lib/api';
import { STATUS, usdc } from '@/lib/format';
import { useRefreshing, useShipment } from '@/lib/live';
import { JobActions } from './actions';
import { AuctionPanel } from './auction';
import { BiltyReceipt } from './bilty';
import { RouteLine } from './route-line';
import { EventLog, JobTimeline } from './timeline';
import { Empty, Pill } from './ui';

export function LoadView({ id }: { id: string }) {
  const { shipment: s, error } = useShipment(id);
  const config = useRefreshing(api.config, 300_000).data;
  if (!s) return <Empty>{error ?? 'Loading load…'}</Empty>;
  const status = STATUS[s.status];
  const lane = findLane(s.load.from, s.load.to);

  return (
    <div className="space-y-6">
      <div className="card grid-lines relative overflow-hidden p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="num text-xs text-faint">{s.id}</span>
          <Pill tone={status.tone} live={status.live}>
            {status.label}
          </Pill>
          {s.source === 'text' && <Pill tone="info">posted in plain English</Pill>}
        </div>
        <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          {lane?.fromName ?? s.load.from} <span className="text-faint">to</span>{' '}
          {lane?.toName ?? s.load.to}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {s.load.size} container &middot; budget{' '}
          <span className="num text-text">{usdc(s.load.maxBudget)} USDC</span> including the broker
          fee &middot; approve above{' '}
          <span className="num text-text">{usdc(s.shipperPolicy.approvalThreshold)}</span>
        </p>
        {s.sourceText && (
          <p className="mt-2 text-sm italic text-faint">&ldquo;{s.sourceText}&rdquo;</p>
        )}
        <div className="mt-5">
          <RouteLine from={s.load.from} to={s.load.to} status={s.status} />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        <div className="space-y-6">
          <AuctionPanel shipment={s} />
          {s.job && <BiltyReceipt shipment={s} config={config} />}
        </div>
        <div className="space-y-6">
          <JobActions shipment={s} config={config} />
          <JobTimeline shipment={s} />
          <EventLog shipment={s} />
        </div>
      </div>
    </div>
  );
}
