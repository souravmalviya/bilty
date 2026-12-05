'use client';
// The job as a digital bilty: the lorry receipt every Indian truckload moves on, with its
// staged payments settled by the escrow contract.
import { findLane } from '@bilty/shared';
import { clock, contractUrl, inr, shortAddress, txUrl, usdc } from '@/lib/format';
import type { BrokerConfig, Shipment } from '@/lib/types';

export function BiltyReceipt({
  shipment: s,
  config,
}: {
  shipment: Shipment;
  config: BrokerConfig | null;
}) {
  const j = s.job;
  if (!j) return null;
  const lane = findLane(s.load.from, s.load.to);
  const paid = s.status === 'PAID' || s.status === 'DELIVERED';
  const refunded = s.status === 'REFUNDED';

  return (
    <div className="relative animate-slide-in">
      <div className="paper overflow-hidden">
        <div className="h-3 bg-[radial-gradient(circle_at_7px_0,var(--color-ink)_5px,transparent_5.5px)] bg-[length:14px_12px] bg-repeat-x" />
        <div className="px-5 pb-5 pt-3 sm:px-6">
          <div className="flex items-start justify-between gap-4 border-b-2 border-dashed border-paper-ink/25 pb-3">
            <div>
              <p className="font-display text-3xl font-extrabold leading-none tracking-tight">
                BILTY
              </p>
              <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-paper-ink/60">
                Lorry receipt &middot; consignment note
              </p>
            </div>
            <div className="text-right text-xs">
              <p className="text-paper-ink/60">No.</p>
              <p className="num text-base font-bold">{s.id}</p>
              <p className="num text-paper-ink/60">
                {new Date(s.load.createdAt).toLocaleDateString('en-IN')}
              </p>
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 py-3 text-sm">
            <Field label="From" value={lane?.fromName ?? s.load.from} />
            <Field label="To" value={lane?.toName ?? s.load.to} />
            <Field label="Container" value={`${j.containerNo} (${s.load.size})`} mono />
            <Field label="Carrier" value={j.carrierName} />
            <Field label="Consignor" value={s.load.shipperAccountId} mono />
            <Field label="Consignee signs at" value={shortAddress(s.load.receiverAddress)} mono />
          </dl>

          <table className="w-full border-y-2 border-dashed border-paper-ink/25 text-sm">
            <tbody className="num">
              <Row label="Freight (carrier)" value={j.price} />
              <Row label={`Broker fee (${(j.feeBps / 100).toFixed(1)}%)`} value={j.fee} />
              <Row label="Total locked in escrow" value={j.total} strong />
            </tbody>
          </table>

          <div className="mt-3 space-y-1.5 text-xs">
            <Stage label="30% to carrier at pickup" amount={j.pickup} tx={j.txs.pickup} />
            <Stage
              label="70% to carrier at signed delivery"
              amount={j.delivery}
              tx={j.txs.delivery}
            />
            <Stage label="Fee to broker at delivery" amount={j.fee} tx={j.txs.delivery} />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-paper-ink/60">
            <span>
              Escrow:{' '}
              {config?.escrow ? (
                <a
                  href={contractUrl(config.escrow)}
                  target="_blank"
                  rel="noreferrer"
                  className="underline"
                >
                  BiltyEscrow on Hedera
                </a>
              ) : (
                'BiltyEscrow'
              )}
            </span>
            <span className="num">job {shortAddress(j.jobIdHex)}</span>
          </div>
        </div>
        <div className="h-3 bg-[radial-gradient(circle_at_7px_12px,var(--color-ink)_5px,transparent_5.5px)] bg-[length:14px_12px] bg-repeat-x" />
      </div>

      {(paid || refunded) && (
        <div
          className={`pointer-events-none absolute right-6 top-16 animate-stamp rounded-lg border-4 px-4 py-1 font-display text-3xl font-extrabold tracking-widest ${
            paid ? 'border-green-700/70 text-green-700/80' : 'border-red-700/60 text-red-700/70'
          }`}
        >
          {paid ? 'PAID' : 'REFUNDED'}
        </div>
      )}
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase tracking-wider text-paper-ink/55">{label}</dt>
      <dd className={`truncate font-medium ${mono ? 'num text-[13px]' : ''}`}>{value}</dd>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <tr className={strong ? 'font-bold' : ''}>
      <td className="py-1.5 font-sans">{label}</td>
      <td className="py-1.5 text-right">{usdc(value)} USDC</td>
      <td className="w-24 py-1.5 text-right text-paper-ink/55">{inr(value)}</td>
    </tr>
  );
}

function Stage({ label, amount, tx }: { label: string; amount: string; tx?: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-2">
        <span
          className={`grid size-4 place-items-center rounded-full text-[10px] ${tx ? 'bg-green-700 text-paper' : 'border border-paper-ink/30'}`}
        >
          {tx ? '✓' : ''}
        </span>
        {label}
      </span>
      <span className="num">
        {usdc(amount)}{' '}
        {tx && (
          <a href={txUrl(tx)} target="_blank" rel="noreferrer" className="ml-1 underline">
            tx
          </a>
        )}
      </span>
    </div>
  );
}

export function receiptTime(ts?: number) {
  return clock(ts);
}
