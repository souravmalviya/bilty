'use client';
// Post a load: describe it in plain English (an LLM turns it into a load) or use the form.
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { findLane, LANES, laneBaseCost } from '@bilty/shared';
import { api } from '@/lib/api';
import { inr, usdc } from '@/lib/format';
import { rememberShipment } from '@/lib/live';
import { connectWallet, hasWallet } from '@/lib/wallet';
import { Button, Card, Eyebrow } from './ui';

const EXAMPLES = [
  'Move a 40ft container from JNPT to Bhiwandi this afternoon. Max 6 USDC.',
  '20ft box from Chennai port to Sriperumbudur, budget 4 USDC',
  'Need a 40ft from Mundra to Ahmedabad, can pay up to 9 USDC',
];

export function PostLoad() {
  const router = useRouter();
  const [mode, setMode] = useState<'text' | 'form'>('text');
  const [text, setText] = useState(EXAMPLES[0]!);
  const [lane, setLane] = useState(`${LANES[0]!.from}|${LANES[0]!.to}`);
  const [size, setSize] = useState<'20ft' | '40ft'>('40ft');
  const [budget, setBudget] = useState('6');
  const [approval, setApproval] = useState('5');
  const [ownWallet, setOwnWallet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const estimate = useMemo(() => {
    const [from, to] = lane.split('|');
    const l = findLane(from!, to!);
    if (!l) return null;
    const base = laneBaseCost(l.distanceKm, size);
    return { low: (base * 104n) / 100n, high: (base * 125n) / 100n };
  }, [lane, size]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      let body: Record<string, unknown>;
      if (mode === 'text') {
        body = { text };
      } else {
        const [from, to] = lane.split('|');
        body = { from, to, size, maxBudget: budget, approvalThreshold: approval };
        if (ownWallet) {
          const account = await connectWallet();
          body.shipperAddress = account;
          body.shipperAccountId = account;
        }
      }
      const shipment = await api.postLoad(body);
      rememberShipment(shipment);
      router.push(`/loads/${shipment.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <Eyebrow>Post a load</Eyebrow>
        <div className="flex rounded-lg bg-panel-2 p-0.5 text-xs ring-1 ring-line">
          {(['text', 'form'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`focus-ring rounded-md px-3 py-1 transition ${mode === m ? 'bg-tint/10 text-text' : 'text-muted'}`}
            >
              {m === 'text' ? 'Describe it' : 'Form'}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={submit} className="mt-4 space-y-4">
        {mode === 'text' ? (
          <>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={3}
              className="focus-ring w-full resize-none rounded-xl bg-panel-2 px-4 py-3 text-sm leading-relaxed ring-1 ring-line placeholder:text-faint"
              placeholder="40ft from JNPT to Bhiwandi tomorrow morning, max 6 USDC"
            />
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => setText(example)}
                  className="focus-ring rounded-full px-3 py-1 text-xs text-muted ring-1 ring-line hover:text-text"
                >
                  {example.split(',')[0]!.split('.')[0]}
                </button>
              ))}
            </div>
            <p className="text-xs text-faint">
              An AI model reads your message and fills in the load. Fixed rules check the lane and
              cap the budget before anything happens.
            </p>
          </>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className="text-xs text-muted">Lane</span>
              <select
                value={lane}
                onChange={(e) => setLane(e.target.value)}
                className="focus-ring mt-1 w-full rounded-xl bg-panel-2 px-3 py-2.5 text-sm ring-1 ring-line"
              >
                {LANES.map((l) => (
                  <option key={`${l.from}|${l.to}`} value={`${l.from}|${l.to}`}>
                    {l.fromName} to {l.toName} (~{l.distanceKm} km)
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="text-xs text-muted">Container</span>
              <select
                value={size}
                onChange={(e) => setSize(e.target.value as '20ft' | '40ft')}
                className="focus-ring mt-1 w-full rounded-xl bg-panel-2 px-3 py-2.5 text-sm ring-1 ring-line"
              >
                <option value="40ft">40ft</option>
                <option value="20ft">20ft</option>
              </select>
            </label>
            <label>
              <span className="text-xs text-muted">Max budget (USDC, incl. fee)</span>
              <input
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                inputMode="decimal"
                className="num focus-ring mt-1 w-full rounded-xl bg-panel-2 px-3 py-2.5 text-sm ring-1 ring-line"
              />
            </label>
            <label>
              <span className="text-xs text-muted">Ask me to approve above (USDC)</span>
              <input
                value={approval}
                onChange={(e) => setApproval(e.target.value)}
                inputMode="decimal"
                className="num focus-ring mt-1 w-full rounded-xl bg-panel-2 px-3 py-2.5 text-sm ring-1 ring-line"
              />
            </label>
            {hasWallet() && (
              <label className="flex items-center gap-2 self-end pb-2 text-xs text-muted">
                <input
                  type="checkbox"
                  checked={ownWallet}
                  onChange={(e) => setOwnWallet(e.target.checked)}
                />
                Ship from my wallet (I fund the escrow)
              </label>
            )}
            {estimate && (
              <p className="text-xs text-faint sm:col-span-2">
                Typical carrier price on this lane:{' '}
                <span className="num text-muted">{usdc(estimate.low)}</span> to{' '}
                <span className="num text-muted">{usdc(estimate.high)}</span> USDC (
                {inr(estimate.low)} to {inr(estimate.high)} at a demo rate).
              </p>
            )}
          </div>
        )}

        {error && <p className="rounded-lg bg-stop/10 px-3 py-2 text-sm text-stop">{error}</p>}
        <Button type="submit" busy={busy} className="w-full">
          Start auction
        </Button>
      </form>
    </Card>
  );
}
