'use client';
// Home: broker vitals, post a load, and the live load board.
import Link from 'next/link';
import { api } from '@/lib/api';
import { useNow, useRefreshing, useShipments } from '@/lib/live';
import { Flow } from './flow';
import { Hero } from './hero';
import { LoadCard } from './load-card';
import { PostLoad } from './post-load';
import { Empty, Pill, SectionTitle, Stat } from './ui';

const TIER_TONE = { healthy: 'go', tight: 'warn', critical: 'stop', paused: 'stop' } as const;

export function BrokerStrip() {
  const { data: pnl } = useRefreshing(api.pnl, 30_000);
  return (
    <div>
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
      <p className="mt-2 text-xs text-faint">
        Live, not mock: every revenue and cost line is on the broker&apos;s public ledger (Hedera
        HCS), and the treasury is its real testnet balance.{' '}
        <Link href="/broker" className="text-info hover:underline">
          See every line
        </Link>
      </p>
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
      <Hero />

      <section id="post" className="grid scroll-mt-20 items-start gap-6 lg:grid-cols-2">
        <PostLoad />
        <Flow />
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
    </div>
  );
}
