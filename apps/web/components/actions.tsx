'use client';
// What the shipper or receiver can do next, depending on the job status.
import Link from 'next/link';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { Address } from 'viem';
import { api } from '@/lib/api';
import { usdc } from '@/lib/format';
import { rememberShipment } from '@/lib/live';
import type { BrokerConfig, Shipment } from '@/lib/types';
import { connectWallet, fundFromWallet, hasWallet } from '@/lib/wallet';
import { Button, Card, Eyebrow } from './ui';

export function JobActions({
  shipment: s,
  config,
}: {
  shipment: Shipment;
  config: BrokerConfig | null;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);

  const podUrl = typeof window !== 'undefined' ? `${window.location.origin}/pod/${s.id}` : '';
  useEffect(() => {
    if (s.status !== 'PICKED_UP' || !podUrl) return;
    QRCode.toDataURL(podUrl, {
      margin: 1,
      width: 180,
      color: { dark: '#0a0c0f', light: '#f4eee2' },
    })
      .then(setQr)
      .catch(() => setQr(null));
  }, [s.status, podUrl]);

  async function run(label: string, action: () => Promise<Shipment>) {
    setBusy(label);
    setError(null);
    try {
      rememberShipment(await action());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const demoShipper = config?.demo.shipper?.address?.toLowerCase();
  const isDemoShipper = demoShipper && s.load.shipperAddress.toLowerCase() === demoShipper;

  let body: React.ReactNode;
  switch (s.status) {
    case 'POSTED':
    case 'BIDDING':
    case 'COUNTER':
      body = (
        <p className="text-sm text-muted">The broker is running the auction. Nothing to do yet.</p>
      );
      break;
    case 'AWARDING':
      body = (
        <p className="text-sm text-muted">
          The rules picked a winner. The broker is creating the escrow job on Hedera; funding opens
          as soon as it is confirmed.
        </p>
      );
      break;
    case 'NEEDS_APPROVAL':
      body = (
        <>
          <p className="text-sm text-muted">
            The total is above your approval threshold, so the broker waits for you before creating
            the escrow job.
          </p>
          <Button
            busy={busy === 'approve'}
            onClick={() => run('approve', () => api.approve(s.id))}
            className="w-full"
          >
            Approve award
          </Button>
        </>
      );
      break;
    case 'AWARDED':
      body = (
        <>
          <p className="text-sm text-muted">
            Lock <span className="num text-text">{usdc(s.job?.total)} USDC</span> in the Hedera
            escrow. The carrier is told to send the truck once it is funded.
          </p>
          {isDemoShipper ? (
            <Button
              busy={busy === 'fund'}
              onClick={() => run('fund', () => api.fundDemo(s.id))}
              className="w-full"
            >
              Fund escrow as demo shipper
            </Button>
          ) : (
            <Button
              busy={busy === 'wallet'}
              disabled={!hasWallet() || !config?.escrow || !s.job}
              onClick={() =>
                run('wallet', async () => {
                  const account = await connectWallet();
                  if (account.toLowerCase() !== s.load.shipperAddress.toLowerCase()) {
                    throw new Error('Connect the wallet that posted this load');
                  }
                  const tx = await fundFromWallet({
                    account,
                    usdc: config!.usdc.address as Address,
                    escrow: config!.escrow as Address,
                    jobIdHex: s.job!.jobIdHex,
                    total: BigInt(s.job!.total),
                  });
                  return api.funded(s.id, tx);
                })
              }
              className="w-full"
            >
              Fund from my wallet
            </Button>
          )}
        </>
      );
      break;
    case 'FUNDED':
      body = (
        <p className="text-sm text-muted">
          Funds are locked. Waiting for <span className="text-text">{s.job?.carrierName}</span> to
          confirm pickup with a signed message. 30% is released when it does.
        </p>
      );
      break;
    case 'PICKED_UP':
      body = (
        <>
          <p className="text-sm text-muted">
            The container is on the road. At the factory gate the receiver signs proof of delivery
            on their phone.
          </p>
          <div className="flex items-center gap-4">
            {qr && (
              <img src={qr} alt="QR code for the delivery page" className="size-28 rounded-lg" />
            )}
            <div className="space-y-2 text-sm">
              <Link href={`/pod/${s.id}`} className="focus-ring block text-info hover:underline">
                Open delivery page
              </Link>
              <p className="text-xs text-faint">Scan with the receiver phone.</p>
            </div>
          </div>
          {config?.demo.enabled && (
            <Button
              variant="outline"
              busy={busy === 'pod'}
              onClick={() => run('pod', () => api.podDemo(s.id))}
              className="w-full"
            >
              Sign delivery as demo receiver
            </Button>
          )}
        </>
      );
      break;
    case 'PAID':
      body = (
        <p className="text-sm text-muted">
          Done. The carrier received{' '}
          <span className="num text-text">{usdc(s.job?.price)} USDC</span> and the broker earned its{' '}
          <span className="num text-text">{usdc(s.job?.fee)} USDC</span> fee, all settled by the
          contract.
        </p>
      );
      break;
    case 'REJECTED':
      body = (
        <p className="text-sm text-muted">
          No carrier passed the rules for this load.{' '}
          <Link href="/" className="text-info hover:underline">
            Post another load
          </Link>
          .
        </p>
      );
      break;
    default:
      body = <p className="text-sm text-muted">Status: {s.status}</p>;
  }

  return (
    <Card className="space-y-3 p-5">
      <Eyebrow>Next step</Eyebrow>
      {body}
      {error && <p className="rounded-lg bg-stop/10 px-3 py-2 text-sm text-stop">{error}</p>}
      {s.error && <p className="rounded-lg bg-stop/10 px-3 py-2 text-xs text-stop">{s.error}</p>}
    </Card>
  );
}
