// One complete job from the terminal: post, auction, award, fund, pickup, signed delivery, paid.
// Uses the public broker API (demo shipper and demo receiver keys on the broker side).
// Usage: npm run demo:job   (broker and carriers must be running)
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';

loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const BROKER = (
  process.env['DEMO_BROKER_URL'] ??
  process.env['PUBLIC_BROKER_URL'] ??
  'http://localhost:4000'
).replace(/\/$/, '');

interface Shipment {
  id: string;
  status: string;
  error?: string;
  job?: {
    carrierName: string;
    price: string;
    fee: string;
    txs: Record<string, string | undefined>;
  };
  decision?: { explanation: string };
  timeline: { type: string; text: string }[];
}

async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(`${BROKER}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(json.error ?? `${method} ${path} failed (${response.status})`);
  return json;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Timeline lines already printed, so each wait only prints what is new. */
let seen = 0;

async function waitFor(id: string, statuses: string[], timeoutMs: number): Promise<Shipment> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const s = await api<Shipment>(`/loads/${id}`);
    for (const event of s.timeline.slice(seen))
      console.log(`  ${event.type.padEnd(14)} ${event.text}`);
    seen = s.timeline.length;
    if (statuses.includes(s.status)) return s;
    if (s.error) throw new Error(s.error);
    await sleep(1_500);
  }
  throw new Error(`Timed out waiting for ${statuses.join(' or ')}`);
}

async function main(): Promise<void> {
  console.log(`Broker: ${BROKER}\n`);
  const load = await api<Shipment>('/loads', 'POST', {
    text:
      process.argv[2] ?? 'Move a 40ft container from JNPT to Bhiwandi this afternoon, max 6 USDC',
  });
  console.log(`Posted ${load.id}`);

  let s = await waitFor(load.id, ['AWARDED', 'NEEDS_APPROVAL', 'REJECTED'], 120_000);
  if (s.status === 'REJECTED') throw new Error('No award. See the reasons above.');
  if (s.status === 'NEEDS_APPROVAL') {
    console.log('\nApproving as the shipper');
    await api(`/loads/${s.id}/approve`, 'POST');
    s = await waitFor(s.id, ['AWARDED'], 120_000);
  }
  console.log(`\n${s.decision?.explanation ?? ''}\n\nFunding escrow as the demo shipper`);
  await api(`/jobs/${s.id}/fund`, 'POST');
  s = await waitFor(s.id, ['PICKED_UP'], 180_000);

  console.log('\nReceiver signs proof of delivery (demo key)');
  await api(`/jobs/${s.id}/pod/demo`, 'POST');
  s = await waitFor(s.id, ['PAID'], 120_000);

  console.log('\nPaid. HashScan:');
  for (const [step, tx] of Object.entries(s.job?.txs ?? {})) {
    if (tx) console.log(`  ${step.padEnd(9)} https://hashscan.io/testnet/transaction/${tx}`);
  }
}

main().catch((error: unknown) => {
  console.error(`\nDemo failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
