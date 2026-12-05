'use client';
// Home: broker vitals, post a load, and the live load board.
import Link from 'next/link';
import { api } from '@/lib/api';
import { useNow, useRefreshing, useShipments } from '@/lib/live';
import { LoadCard } from './load-card';
import { PostLoad } from './post-load';
import { Empty, Eyebrow, Pill, SectionTitle, Stat } from './ui';

const TIER_TONE = { healthy: 'go', tight: 'warn', critical: 'stop', paused: 'stop' } as const;

export function BrokerStrip() {
  const { data: pnl } = useRefreshing(api.pnl, 30_000);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat
        label="Broker net P&L"
        value={pnl ? `$${pnl.display.net}` : '-'}
        tone={pnl && pnl.display.net.startsWith('-') ? 'stop' : 'go'}
        sub="all revenue minus all costs"
      />
      <Stat
        label="Revenue from other agents"
        value={pnl ? `$${pnl.display.externalRevenue}` : '-'}
        tone="saffron"
        sub={`${pnl?.pnl.externalPayers.length ?? 0} external payers`}
      />
      <Stat
        label="Runway"
        value={pnl ? (pnl.runwayDays === null ? 'n/a' : `${pnl.runwayDays.toFixed(1)} d`) : '-'}
        sub={
          pnl ? (
            <Pill tone={TIER_TONE[pnl.tier.tier]}>
              {pnl.tier.tier}
              {pnl.simulated ? ' (simulated)' : ''}
            </Pill>
          ) : null
        }
      />
      <Stat
        label="Current broker fee"
        value={pnl ? `${(pnl.tier.feeBps / 100).toFixed(1)}%` : '-'}
        sub="moves with runway"
      />
    </div>
  );
}

export function Home() {
  const { shipments, loaded } = useShipments();
  const now = useNow(500);
  const active = shipments.filter((s) => !['PAID', 'REJECTED', 'REFUNDED'].includes(s.status));
  const done = shipments.filter((s) => ['PAID', 'REJECTED', 'REFUNDED'].includes(s.status));

  return (
    <div className="space-y-10">
      <section className="grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="pt-2">
          <Eyebrow>Agentic freight market &middot; India</Eyebrow>
          <h1 className="mt-3 font-display text-4xl font-extrabold leading-[1.02] tracking-tight sm:text-6xl">
            The broker is an agent.
            <br />
            <span className="text-saffron">The bilty is a contract.</span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-muted">
            Post a container load. The Bilty broker finds carrier agents through ENS, runs a short
            auction with one counter-offer, and picks the winner with fixed rules. Payment sits in a
            USDC escrow on Hedera: 30% at pickup, the rest when the receiver signs on their phone.
            The broker keeps its fee and pays its own way.
          </p>
          <div className="mt-6 flex flex-wrap gap-2 text-xs">
            <Pill tone="saffron">Hedera escrow + HCS ledger</Pill>
            <Pill tone="info">ENSv2 agent identities</Pill>
            <Pill tone="go">x402 paid quotes</Pill>
            <Pill>ERC-8004 registered</Pill>
          </div>
        </div>
        <PostLoad />
      </section>

      <BrokerStrip />

      <section>
        <SectionTitle
          eyebrow="Load board"
          title={active.length ? `${active.length} moving now` : 'Load board'}
          action={
            <Link href="/broker" className="text-sm text-info hover:underline">
              Broker P&amp;L
            </Link>
          }
        />
        {!loaded ? (
          <Empty>Connecting to the broker&hellip;</Empty>
        ) : shipments.length === 0 ? (
          <Empty>No loads yet. Post one above to watch the carrier agents bid.</Empty>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[...active, ...done].slice(0, 24).map((s) => (
              <LoadCard key={s.id} shipment={s} now={now} />
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionTitle eyebrow="How it works" title="One load, five agents, zero phone calls" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            [
              'Discover',
              'The broker reads its carrier fleet from ENS. Each bid is signed and checked against the carrier ENS address.',
            ],
            [
              'Decide',
              'Policy rules pick the winner (price, ETA, reputation). The LLM only parses text and explains, and its numbers are checked.',
            ],
            [
              'Escrow',
              'USDC locks in BiltyEscrow on Hedera. 30% at pickup, 70% plus the broker fee at signed delivery.',
            ],
            [
              'Account',
              'Every event, revenue and cost line goes to Hedera Consensus Service. Reputation is written back to ENS.',
            ],
          ].map(([title, text], i) => (
            <div key={title} className="card p-4">
              <p className="num text-xs text-saffron">0{i + 1}</p>
              <p className="mt-1 font-display text-lg font-bold">{title}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">{text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
