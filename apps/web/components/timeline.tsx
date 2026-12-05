'use client';
// Job steps from posting to payment. Every step links to its Hedera transaction and HCS message.
import { clock, topicUrl, txUrl } from '@/lib/format';
import type { ApiEvent, Shipment } from '@/lib/types';
import { Card, ExtLink, Eyebrow } from './ui';

interface Step {
  label: string;
  done: boolean;
  at?: number;
  tx?: string;
  event?: ApiEvent;
}

export function JobTimeline({ shipment: s }: { shipment: Shipment }) {
  const find = (type: string) => s.timeline.find((e) => e.type === type);
  const j = s.job;
  const steps: Step[] = [
    { label: 'Load posted', done: true, at: s.load.createdAt, event: find('LOAD_POSTED') },
    {
      label: 'Auction and counter-offer',
      done: Boolean(s.decision),
      at: s.auction.openedAt,
      event: find('AUCTION_OPEN'),
    },
    {
      label:
        s.status === 'REJECTED' ? 'No award by policy' : 'Awarded by policy, escrow job created',
      done: Boolean(j) || s.status === 'REJECTED',
      at: j?.awardedAt ?? s.decision?.decidedAt,
      tx: j?.txs.create,
      event: find('AWARD') ?? find('REJECTED'),
    },
    {
      label: 'Shipper funded escrow',
      done: Boolean(j?.fundedAt),
      at: j?.fundedAt,
      tx: j?.txs.fund,
      event: find('FUNDED'),
    },
    {
      label: '30% released at pickup',
      done: Boolean(j?.pickedUpAt),
      at: j?.pickedUpAt,
      tx: j?.txs.pickup,
      event: find('PICKUP'),
    },
    {
      label: 'Receiver signed delivery, 70% and fee released',
      done: s.status === 'PAID',
      at: j?.deliveredAt,
      tx: j?.txs.delivery,
      event: find('PAID'),
    },
  ];
  const current = steps.findIndex((step) => !step.done);

  return (
    <Card className="p-5">
      <Eyebrow>Job timeline</Eyebrow>
      <ol className="mt-4 space-y-0">
        {steps.map((step, i) => (
          <li key={step.label} className="relative flex gap-3 pb-5 last:pb-0">
            {i < steps.length - 1 && (
              <span
                className={`absolute left-[9px] top-6 h-[calc(100%-18px)] w-px ${step.done ? 'bg-saffron/50' : 'bg-line'}`}
              />
            )}
            <span
              className={`relative mt-0.5 grid size-[19px] shrink-0 place-items-center rounded-full text-[10px] ${
                step.done
                  ? 'bg-saffron text-on-accent'
                  : i === current
                    ? 'text-saffron ring-2 ring-saffron/60 animate-pulse-dot'
                    : 'ring-1 ring-line-2'
              }`}
            >
              {step.done ? '✓' : ''}
            </span>
            <div className="min-w-0 flex-1">
              <p className={`text-sm ${step.done ? 'text-text' : 'text-muted'}`}>{step.label}</p>
              <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-faint">
                {step.at && <span className="num">{clock(step.at)}</span>}
                {step.tx && <ExtLink href={txUrl(step.tx)}>HashScan</ExtLink>}
                {step.event?.hcs && (
                  <ExtLink href={topicUrl(step.event.hcs.topic)}>
                    HCS #{step.event.hcs.sequence ?? '?'}
                  </ExtLink>
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function EventLog({ shipment: s }: { shipment: Shipment }) {
  return (
    <Card className="p-5">
      <Eyebrow>Public log (HCS messages)</Eyebrow>
      <ul className="mt-3 space-y-2.5">
        {[...s.timeline].reverse().map((event, i) => (
          <li key={`${event.ts}-${i}`} className="flex gap-3 text-sm">
            <span className="num w-16 shrink-0 pt-0.5 text-[11px] text-faint">
              {clock(event.ts)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-muted">
                <span className="num mr-1.5 rounded bg-tint/5 px-1 text-[10px] text-faint">
                  {event.type}
                </span>
                {event.text}
              </p>
              <div className="flex gap-3 text-xs">
                {event.tx && <ExtLink href={txUrl(event.tx)}>tx</ExtLink>}
                {event.hcs && (
                  <ExtLink href={topicUrl(event.hcs.topic)}>
                    topic {event.hcs.topic} #{event.hcs.sequence ?? '?'}
                  </ExtLink>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
