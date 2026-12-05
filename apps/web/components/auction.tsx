'use client';
// The live auction: signed bids arrive, one counter-offer round, then the policy decision.
import { api } from '@/lib/api';
import { clock, usdc } from '@/lib/format';
import { useNow, useRefreshing } from '@/lib/live';
import type { Shipment } from '@/lib/types';
import { Card, Eyebrow, Identicon, Pill } from './ui';

export function AuctionPanel({ shipment: s }: { shipment: Shipment }) {
  const now = useNow(250);
  const agents = useRefreshing(api.agents, 60_000).data;
  const reputation = (name: string) => agents?.carriers.find((c) => c.ensName === name)?.reputation;
  const winner = s.decision?.result.winner?.carrierName;
  const bids = s.auction.bids;
  const maxPrice = bids.reduce((m, b) => (BigInt(b.price) > m ? BigInt(b.price) : m), 0n);
  const waiting = s.auction.invited.filter((name) => !bids.some((b) => b.carrierName === name));
  const rejected = s.timeline.filter((e) => e.type === 'BID_REJECTED');
  const open = s.auction.openedAt ?? s.load.createdAt;
  const closes = s.auction.closesAt ?? open;
  const bidding = s.status === 'BIDDING';
  const remaining = Math.max(0, Math.ceil((closes - now) / 1000));
  const pct = bidding
    ? Math.min(100, Math.max(0, ((now - open) / Math.max(1, closes - open)) * 100))
    : 100;
  const counter = s.auction.counter;

  const phase =
    s.status === 'POSTED'
      ? 'Finding carriers'
      : bidding
        ? `Bidding closes in ${remaining}s`
        : s.status === 'COUNTER'
          ? 'Counter-offer round'
          : 'Auction closed';

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <Eyebrow>Live auction</Eyebrow>
            <p className="mt-1 font-display text-lg font-bold">{phase}</p>
          </div>
          <Pill
            tone={bidding || s.status === 'COUNTER' ? 'saffron' : 'muted'}
            live={bidding || s.status === 'COUNTER'}
          >
            {s.auction.invited.length} carriers invited
          </Pill>
        </div>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-tint/5">
          <div
            className="h-full bg-saffron transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      <ul className="divide-y divide-line">
        {bids.map((bid) => {
          const price = BigInt(bid.price);
          const rep = reputation(bid.carrierName);
          const isWinner = winner === bid.carrierName;
          return (
            <li
              key={bid.carrierName}
              className={`animate-slide-in px-5 py-3.5 ${isWinner ? 'bg-saffron/[0.06] shadow-[inset_3px_0_0_var(--color-saffron)]' : ''}`}
            >
              <div className="flex items-center gap-3">
                <Identicon seed={bid.address} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-medium">{bid.carrierName}</p>
                    <span
                      className="rounded bg-go/10 px-1.5 py-0.5 text-[10px] font-medium text-go"
                      title={bid.signature}
                    >
                      signed
                    </span>
                    {bid.countered && <Pill tone="saffron">took counter</Pill>}
                    {isWinner && <Pill tone="go">winner</Pill>}
                  </div>
                  <p className="mt-0.5 text-xs text-muted">
                    ETA {bid.etaMinutes} min
                    {rep && (
                      <>
                        {' '}
                        &middot; {(rep.onTimeBps / 100).toFixed(0)}% on time over {rep.jobs} jobs
                      </>
                    )}{' '}
                    &middot; {clock(bid.submittedAt)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="num text-lg font-semibold">{usdc(bid.price)}</p>
                  <p className="text-[10px] uppercase tracking-wider text-faint">USDC</p>
                </div>
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-tint/5">
                <div
                  className={`h-full rounded-full ${isWinner ? 'bg-saffron' : 'bg-line-2'}`}
                  style={{ width: `${maxPrice ? Number((price * 100n) / maxPrice) : 0}%` }}
                />
              </div>
            </li>
          );
        })}
        {(s.status === 'BIDDING' || s.status === 'POSTED') &&
          waiting.map((name) => (
            <li key={name} className="flex items-center gap-3 px-5 py-3.5 text-sm text-faint">
              <span className="size-[34px] animate-pulse rounded-full bg-tint/5" />
              <span className="flex-1 truncate">{name}</span>
              <span className="text-xs">pricing the lane&hellip;</span>
            </li>
          ))}
        {rejected.map((event) => (
          <li key={event.ts + event.text} className="px-5 py-2.5 text-xs text-stop">
            Rejected: {event.text}
          </li>
        ))}
        {bids.length === 0 && s.status !== 'BIDDING' && s.status !== 'POSTED' && (
          <li className="px-5 py-6 text-center text-sm text-muted">No bids were placed.</li>
        )}
      </ul>

      {counter && (
        <div className="border-t border-line px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-saffron text-xs font-bold text-on-accent">
              B
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted">
                broker &middot; counter-offer to {counter.sentTo.length} carriers &middot;{' '}
                {counter.writtenBy === 'llm'
                  ? 'message written by the AI model'
                  : 'template message'}
              </p>
              <div className="mt-1.5 rounded-2xl rounded-tl-sm bg-panel-2 px-4 py-3 text-sm ring-1 ring-line">
                {counter.message}
              </div>
              <p className="mt-1.5 text-xs text-faint">
                Price set by rule: median bid minus 5% ={' '}
                <span className="num text-saffron">{usdc(counter.target)} USDC</span>
              </p>
              {counter.replies.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {counter.replies.map((r) => (
                    <Pill key={r.carrierName} tone={r.accept ? 'go' : 'muted'}>
                      {r.carrierName.split('.')[0]}:{' '}
                      {r.accept ? `accepts ${usdc(r.price)}` : 'holds'}
                    </Pill>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {s.decision && <Decision shipment={s} />}
    </Card>
  );
}

function Decision({ shipment: s }: { shipment: Shipment }) {
  const d = s.decision!;
  const tone =
    d.result.decision === 'award' ? 'go' : d.result.decision === 'needs_approval' ? 'warn' : 'stop';
  const label =
    d.result.decision === 'award'
      ? 'Awarded'
      : d.result.decision === 'needs_approval'
        ? 'Needs your approval'
        : 'No award';
  return (
    <div className="border-t border-line bg-panel-2/60 px-5 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={tone}>{label}</Pill>
        <span className="text-xs text-muted">
          Decided by fixed rules. Explanation{' '}
          {d.explainedBy === 'llm' ? 'written by the AI model, numbers checked' : 'from a template'}
          .
        </span>
      </div>
      <p className="mt-2.5 text-sm leading-relaxed">{d.explanation}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {d.result.reasons.map((r, i) => (
          <span
            key={i}
            title={r.detail}
            className="num rounded-md bg-tint/5 px-2 py-0.5 text-[10px] text-muted ring-1 ring-line"
          >
            {r.rule} {r.code}
            {r.carrierName ? ` ${r.carrierName.split('.')[0]}` : ''}
          </span>
        ))}
      </div>
      {d.result.ranking.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[460px] text-xs">
            <thead className="text-faint">
              <tr className="text-left">
                <th className="pb-1.5 font-normal">Carrier</th>
                <th className="pb-1.5 text-right font-normal">Price</th>
                <th className="pb-1.5 text-right font-normal">Price score</th>
                <th className="pb-1.5 text-right font-normal">ETA score</th>
                <th className="pb-1.5 text-right font-normal">Reputation</th>
                <th className="pb-1.5 text-right font-normal">Total</th>
              </tr>
            </thead>
            <tbody className="num">
              {d.result.ranking.map((r, i) => (
                <tr key={r.bid.carrierName} className={i === 0 ? 'text-saffron' : 'text-muted'}>
                  <td className="py-1 font-sans">{r.bid.carrierName.split('.')[0]}</td>
                  <td className="py-1 text-right">{usdc(r.bid.price)}</td>
                  <td className="py-1 text-right">{r.priceScore}</td>
                  <td className="py-1 text-right">{r.etaScore}</td>
                  <td className="py-1 text-right">{r.reputationScore}</td>
                  <td className="py-1 text-right font-semibold">{r.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-faint">
            Weights: price 50%, ETA 20%, reputation 30%. Scores are out of 10000.
          </p>
        </div>
      )}
    </div>
  );
}
