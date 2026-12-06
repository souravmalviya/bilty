'use client';
// The broker's books: everything here is rebuilt from the public HCS ledger topic and live balances.
import { useState } from 'react';
import { tinybarsToUsdMicros } from '@bilty/shared';
import { api } from '@/lib/api';
import { accountUrl, clock, hbar, ledgerNote, topicUrl, txUrl, usdc } from '@/lib/format';
import { useRefreshing } from '@/lib/live';
import type { LedgerLine, Pnl } from '@/lib/types';
import { Button, Card, Empty, ExtLink, Eyebrow, Pill, SectionTitle, Stat } from './ui';

const KIND_LABEL: Record<string, string> = {
  broker_fee: 'Job fees',
  x402_quote: 'Quotes sold (x402)',
  x402_purchase: 'Data bought (x402)',
  gas: 'Hedera gas',
  llm_offchain: 'LLM (off-chain)',
  swap: 'Treasury swap',
};

const TIERS = [
  { tier: 'paused', from: 0, to: 3, color: 'var(--color-stop)' },
  { tier: 'critical', from: 3, to: 7, color: '#ff8f5a' },
  { tier: 'tight', from: 7, to: 14, color: 'var(--color-warn)' },
  { tier: 'healthy', from: 14, to: 30, color: 'var(--color-go)' },
];

function RunwayGauge({ pnl }: { pnl: Pnl }) {
  const days = pnl.runwayDays ?? 30;
  const clamped = Math.min(30, Math.max(0, days));
  const angle = (clamped / 30) * 180;
  const arc = (from: number, to: number) => {
    const a0 = Math.PI - (from / 30) * Math.PI;
    const a1 = Math.PI - (to / 30) * Math.PI;
    const p = (a: number, r: number) => `${100 + r * Math.cos(a)} ${100 - r * Math.sin(a)}`;
    return `M ${p(a0, 80)} A 80 80 0 0 1 ${p(a1, 80)}`;
  };
  return (
    <svg
      viewBox="0 0 200 120"
      className="w-full max-w-xs"
      role="img"
      aria-label={`Runway ${days.toFixed(1)} days`}
    >
      {TIERS.map((t) => (
        <path
          key={t.tier}
          d={arc(t.from, t.to)}
          stroke={t.color}
          strokeWidth="14"
          fill="none"
          opacity={0.85}
        />
      ))}
      <g transform={`rotate(${angle - 90} 100 100)`}>
        <line
          x1="100"
          y1="100"
          x2="100"
          y2="34"
          stroke="var(--color-text)"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
      <circle cx="100" cy="100" r="6" fill="var(--color-text)" />
      <text x="22" y="116" fill="var(--color-faint)" fontSize="9">
        0d
      </text>
      <text x="170" y="116" fill="var(--color-faint)" fontSize="9">
        30d+
      </text>
    </svg>
  );
}

function CumulativeChart({ lines, pnl }: { lines: LedgerLine[]; pnl: Pnl }) {
  const sorted = [...lines].sort((a, b) => a.ts - b.ts);
  if (sorted.length < 2) {
    return (
      <p className="py-10 text-center text-sm text-faint">
        The chart appears once the ledger has a few lines.
      </p>
    );
  }
  const usd = (l: LedgerLine) =>
    l.asset === 'USDC' ? BigInt(l.amount) : tinybarsToUsdMicros(BigInt(l.amount), pnl.rate);
  let rev = 0n;
  let cost = 0n;
  const points = sorted.map((l) => {
    if (l.type === 'REV') rev += usd(l);
    else cost += usd(l);
    return { ts: l.ts, rev, cost };
  });
  const t0 = points[0]!.ts;
  const t1 = points.at(-1)!.ts || t0 + 1;
  const max = points.reduce((m, p) => (p.rev > m ? p.rev : p.cost > m ? p.cost : m), 1n);
  const W = 600;
  const H = 180;
  const x = (ts: number) => 8 + ((ts - t0) / Math.max(1, t1 - t0)) * (W - 16);
  const y = (v: bigint) => H - 12 - Number((v * BigInt(H - 28)) / max);
  const path = (key: 'rev' | 'cost') =>
    points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(p.ts).toFixed(1)} ${y(p[key]).toFixed(1)}`)
      .join(' ');
  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-48 w-full"
        role="img"
        aria-label="Cumulative revenue and cost"
      >
        {[0.25, 0.5, 0.75].map((f) => (
          <line
            key={f}
            x1="0"
            x2={W}
            y1={H * f}
            y2={H * f}
            stroke="var(--color-line)"
            strokeDasharray="3 5"
          />
        ))}
        <path d={path('cost')} fill="none" stroke="var(--color-stop)" strokeWidth="2.2" />
        <path d={path('rev')} fill="none" stroke="var(--color-go)" strokeWidth="2.6" />
      </svg>
      <div className="mt-2 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-go" /> Revenue (cumulative, USD)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 bg-stop" /> Costs (cumulative, USD)
        </span>
      </div>
    </div>
  );
}

function Breakdown({
  title,
  values,
  tone,
}: {
  title: string;
  values: Record<string, string>;
  tone: 'go' | 'stop';
}) {
  const entries = Object.entries(values);
  const total = entries.reduce((s, [, v]) => s + BigInt(v), 0n) || 1n;
  return (
    <div>
      <p className="text-xs text-muted">{title}</p>
      <ul className="mt-2 space-y-2">
        {entries.length === 0 && <li className="text-sm text-faint">Nothing yet</li>}
        {entries.map(([kind, v]) => (
          <li key={kind}>
            <div className="flex justify-between text-sm">
              <span>{KIND_LABEL[kind] ?? kind}</span>
              <span className="num">${usdc(v)}</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-tint/5">
              <div
                className={`h-full rounded-full ${tone === 'go' ? 'bg-go' : 'bg-stop'}`}
                style={{ width: `${Number((BigInt(v) * 100n) / total)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function BrokerPnl() {
  const { data: pnl, error, reload } = useRefreshing(api.pnl, 20_000);
  const { data: lines } = useRefreshing(api.ledger, 20_000);
  const config = useRefreshing(api.config, 300_000).data;
  const [busy, setBusy] = useState(false);
  const [boardNote, setBoardNote] = useState<string | null>(null);

  async function clearBoard() {
    if (
      !window.confirm('Remove every load from the load board? On-chain jobs and the ledger stay.')
    )
      return;
    setBusy(true);
    try {
      const { removed } = await api.clearBoard();
      setBoardNote(`Load board cleared (${removed} loads removed).`);
    } catch (e) {
      setBoardNote((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function simulate(days: number | null) {
    setBusy(true);
    try {
      await api.setRunway(days);
      reload();
    } finally {
      setBusy(false);
    }
  }

  if (!pnl) return <Empty>{error ?? 'Loading the broker books…'}</Empty>;
  const tierTone = pnl.tier.tier === 'healthy' ? 'go' : pnl.tier.tier === 'tight' ? 'warn' : 'stop';

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>Broker agent</Eyebrow>
          <h1 className="mt-1 font-display text-4xl font-extrabold tracking-tight">
            Profit and loss
          </h1>
          <p className="mt-1 text-sm text-muted">
            Every line below is a message on the public HCS ledger topic, with its Hedera
            transaction.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          {config && (
            <ExtLink href={accountUrl(config.broker.accountId)}>
              Broker account {config.broker.accountId}
            </ExtLink>
          )}
          {config?.topics.ledger && (
            <ExtLink href={topicUrl(config.topics.ledger)}>
              Ledger topic {config.topics.ledger}
            </ExtLink>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Revenue" value={`$${pnl.display.revenue}`} tone="go" />
        <Stat label="Costs" value={`$${pnl.display.cost}`} tone="stop" />
        <Stat
          label="Net"
          value={`$${pnl.display.net}`}
          tone={pnl.display.net.startsWith('-') ? 'stop' : 'go'}
        />
        <Stat
          label="From other agents"
          value={`$${pnl.display.externalRevenue}`}
          tone="saffron"
          sub={`${pnl.pnl.externalPayers.length} external payers`}
        />
        <Stat
          label="Treasury"
          value={`$${pnl.display.treasury}`}
          sub={`${usdc(pnl.balances.usdc)} USDC + ${hbar(pnl.balances.tinybars)} HBAR`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.6fr]">
        <Card className="p-5">
          <Eyebrow>Runway and pricing</Eyebrow>
          <div className="mt-2 flex flex-col items-center">
            <RunwayGauge pnl={pnl} />
            <p className="num -mt-2 text-3xl font-semibold">
              {pnl.runwayDays === null ? 'n/a' : `${pnl.runwayDays.toFixed(1)} days`}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <Pill tone={tierTone}>{pnl.tier.tier}</Pill>
              <span className="text-sm text-muted">fee {(pnl.tier.feeBps / 100).toFixed(1)}%</span>
              {pnl.simulated && <Pill tone="warn">simulated</Pill>}
            </div>
          </div>
          <ul className="mt-4 space-y-1 text-xs text-muted">
            <li>
              Treasury ${pnl.display.treasury}, burning about ${pnl.display.dailyCost} a day.
            </li>
            <li>HBAR valued with the price from {pnl.priceSource}.</li>
            <li>
              {pnl.tier.useLlm
                ? 'Uses the LLM for messages.'
                : 'Template messages only (saving LLM cost).'}
            </li>
            <li>
              {pnl.tier.optionalSpend
                ? 'Optional paid data allowed.'
                : 'Optional paid data paused.'}
            </li>
            <li>
              {pnl.tier.acceptNewLoads ? 'Accepting new loads.' : 'Paused: new loads are rejected.'}
            </li>
          </ul>
          {config?.demo.enabled && (
            <div className="mt-4 rounded-xl bg-panel-2 p-3 ring-1 ring-line">
              <p className="text-xs text-muted">Demo: simulate a runway to see the fee move</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {[20, 10, 5, 2].map((d) => (
                  <Button
                    key={d}
                    variant="outline"
                    disabled={busy}
                    onClick={() => simulate(d)}
                    className="px-3 py-1.5 text-xs"
                  >
                    {d} days
                  </Button>
                ))}
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => simulate(null)}
                  className="px-3 py-1.5 text-xs"
                >
                  Real runway
                </Button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void clearBoard()}
                  className="px-3 py-1.5 text-xs"
                >
                  Clear load board
                </Button>
                <span className="text-xs text-faint">
                  {boardNote ?? 'Starts a fresh demo run. Jobs holding escrow must finish first.'}
                </span>
              </div>
            </div>
          )}
        </Card>

        <Card className="p-5">
          <Eyebrow>Revenue vs costs over time</Eyebrow>
          <div className="mt-3">
            <CumulativeChart lines={lines ?? []} pnl={pnl} />
          </div>
          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            <Breakdown title="Revenue by source" values={pnl.pnl.revenueByKind} tone="go" />
            <Breakdown title="Costs by kind" values={pnl.pnl.costByKind} tone="stop" />
          </div>
        </Card>
      </div>

      {pnl.pnl.externalPayers.length > 0 && (
        <Card className="p-5">
          <Eyebrow>Paying counterparties (not the builder&apos;s wallets)</Eyebrow>
          <div className="mt-3 flex flex-wrap gap-2">
            {pnl.pnl.externalPayers.map((p) => (
              <a
                key={p}
                href={accountUrl(p)}
                target="_blank"
                rel="noreferrer"
                className="num rounded-lg bg-tint/5 px-2.5 py-1 text-xs ring-1 ring-line hover:ring-line-2"
              >
                {p}
              </a>
            ))}
          </div>
        </Card>
      )}

      <section>
        <SectionTitle eyebrow="Ledger" title={`${lines?.length ?? 0} lines on HCS`} />
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-line text-left text-xs text-faint">
              <tr>
                <th className="px-4 py-2.5 font-normal">Time</th>
                <th className="px-4 py-2.5 font-normal">Kind</th>
                <th className="px-4 py-2.5 text-right font-normal">Amount</th>
                <th className="px-4 py-2.5 font-normal">Counterparty</th>
                <th className="px-4 py-2.5 font-normal">Proof</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {(lines ?? []).slice(0, 80).map((l, i) => (
                <tr key={`${l.ts}-${i}`} className="align-top">
                  <td className="num px-4 py-2.5 text-xs text-faint">{clock(l.ts)}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Pill tone={l.type === 'REV' ? 'go' : 'stop'}>
                        {l.type === 'REV' ? 'revenue' : 'cost'}
                      </Pill>
                      <span>{KIND_LABEL[l.kind] ?? l.kind}</span>
                      {l.external && <Pill tone="saffron">external</Pill>}
                    </div>
                    {l.note && <p className="mt-0.5 text-xs text-faint">{ledgerNote(l.note)}</p>}
                  </td>
                  <td
                    className={`num px-4 py-2.5 text-right ${l.type === 'REV' ? 'text-go' : 'text-stop'}`}
                  >
                    {l.type === 'REV' ? '+' : '-'}
                    {l.asset === 'USDC' ? usdc(l.amount) : hbar(l.amount)} {l.asset}
                  </td>
                  <td className="num px-4 py-2.5 text-xs text-muted">{l.counterparty}</td>
                  <td className="px-4 py-2.5 text-xs">
                    {l.tx ? (
                      <ExtLink href={txUrl(l.tx)}>HashScan</ExtLink>
                    ) : (
                      <span className="text-faint">off-chain</span>
                    )}
                  </td>
                </tr>
              ))}
              {(lines ?? []).length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-faint">
                    No ledger lines yet. Run a load or buy a quote.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      </section>
    </div>
  );
}
