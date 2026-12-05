'use client';
// The receiver's phone page at the factory gate: one big button to sign proof of delivery.
import { useState } from 'react';
import type { Address } from 'viem';
import { findLane } from '@bilty/shared';
import { api } from '@/lib/api';
import { shortAddress, txUrl, usdc } from '@/lib/format';
import { rememberShipment, useRefreshing, useShipment } from '@/lib/live';
import { connectWallet, hasWallet, signProofOfDelivery } from '@/lib/wallet';
import { Button, Empty, ExtLink, Eyebrow, TruckIcon } from './ui';

export function PodView({ id }: { id: string }) {
  const { shipment: s, error: loadError } = useShipment(id);
  const config = useRefreshing(api.config, 300_000).data;
  const [busy, setBusy] = useState<'wallet' | 'demo' | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!s) return <Empty>{loadError ?? 'Loading…'}</Empty>;
  const lane = findLane(s.load.from, s.load.to);
  const j = s.job;

  async function signWithWallet() {
    if (!j || !config?.escrow) return;
    setBusy('wallet');
    setError(null);
    try {
      const account = await connectWallet();
      if (account.toLowerCase() !== s!.load.receiverAddress.toLowerCase()) {
        throw new Error(`This load can only be signed by ${shortAddress(s!.load.receiverAddress)}`);
      }
      const deliveredAt = Math.floor(Date.now() / 1000);
      const signature = await signProofOfDelivery({
        account,
        escrow: config.escrow as Address,
        jobIdHex: j.jobIdHex,
        containerNo: j.containerNo,
        deliveredAt,
      });
      rememberShipment(
        await api.pod(s!.id, { containerNo: j.containerNo, deliveredAt, signature }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function signAsDemo() {
    setBusy('demo');
    setError(null);
    try {
      rememberShipment(await api.podDemo(s!.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const paid = s.status === 'PAID';
  const ready = s.status === 'PICKED_UP';

  return (
    <div className="mx-auto max-w-md space-y-5">
      <div className="card overflow-hidden">
        <div className="bg-saffron px-5 py-4 text-on-accent">
          <Eyebrow>
            <span className="text-on-accent/70">Proof of delivery</span>
          </Eyebrow>
          <p className="num mt-1 text-2xl font-bold">{j?.containerNo ?? s.load.containerNo}</p>
          <p className="text-sm text-on-accent/80">
            {s.load.size} container &middot; bilty {s.id}
          </p>
        </div>
        <div className="space-y-3 px-5 py-4 text-sm">
          <Row label="From" value={lane?.fromName ?? s.load.from} />
          <Row label="To" value={lane?.toName ?? s.load.to} />
          <Row label="Carrier" value={j?.carrierName ?? '-'} />
          <Row
            label="Released to carrier on signing"
            value={j ? `${usdc(j.delivery)} USDC` : '-'}
          />
          <Row label="Signer" value={shortAddress(s.load.receiverAddress)} />
        </div>
      </div>

      {paid ? (
        <div className="card animate-slide-in space-y-2 p-6 text-center">
          <div className="mx-auto grid size-14 place-items-center rounded-full bg-go/15 text-2xl text-go">
            {'✓'}
          </div>
          <p className="font-display text-xl font-bold">Delivery confirmed</p>
          <p className="text-sm text-muted">
            The escrow paid the carrier and the broker. Thank you.
          </p>
          {j?.txs.delivery && (
            <ExtLink href={txUrl(j.txs.delivery)}>See the payment on HashScan</ExtLink>
          )}
        </div>
      ) : ready ? (
        <div className="space-y-3">
          {hasWallet() && (
            <Button
              onClick={signWithWallet}
              busy={busy === 'wallet'}
              className="w-full py-5 text-lg"
            >
              Confirm delivery (sign with wallet)
            </Button>
          )}
          {config?.demo.enabled && (
            <Button
              variant={hasWallet() ? 'outline' : 'primary'}
              onClick={signAsDemo}
              busy={busy === 'demo'}
              className="w-full py-5 text-lg"
            >
              Confirm delivery (demo receiver key)
            </Button>
          )}
          <p className="text-center text-xs text-faint">
            Your signature is checked by the BiltyEscrow contract on Hedera. Only the receiver set
            when the job was created can release the payment.
          </p>
        </div>
      ) : (
        <div className="card flex items-center gap-3 p-5 text-sm text-muted">
          <TruckIcon className="w-10 text-saffron" />
          Not ready to sign yet: the job is {s.status.toLowerCase().replace('_', ' ')}.
        </div>
      )}
      {error && <p className="rounded-lg bg-stop/10 px-3 py-2 text-sm text-stop">{error}</p>}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-muted">{label}</span>
      <span className="num truncate text-right">{value}</span>
    </div>
  );
}
