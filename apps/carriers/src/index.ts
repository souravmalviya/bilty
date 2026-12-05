// Carrier agents HTTP service. The broker calls each carrier at the endpoint published in its
// ENS record (agent-endpoint[a2a]); every reply is signed with the carrier's own key.
import { createHash } from 'node:crypto';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import {
  AGENT_DOMAIN,
  BID_TYPES,
  COUNTER_REPLY_TYPES,
  findLane,
  laneBaseCost,
  PICKUP_TYPES,
  toJson,
  type Load,
} from '@bilty/shared';
import { FLEET, PUBLIC_URL, type Carrier } from './fleet.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '64kb' }));

const send = (res: Response, body: unknown, status = 200) =>
  res.status(status).type('application/json').send(toJson(body));
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function carrierFrom(req: Request): Carrier | undefined {
  return FLEET.find((c) => c.id === req.params['id']);
}

/** Small deterministic price wobble per load (-3% to +3%), so bids differ like real quotes. */
function jitterBps(loadId: string, carrierId: string): number {
  const byte = createHash('sha256').update(`${loadId}:${carrierId}`).digest()[0]!;
  return Math.round((byte / 255) * 600) - 300;
}

function pricing(carrier: Carrier, load: Load) {
  const lane = findLane(load.from, load.to);
  if (!lane) return null;
  const cost = laneBaseCost(lane.distanceKm, load.size);
  const margin = carrier.marginBps + jitterBps(load.id, carrier.id);
  const toCent = (amount: bigint) => (amount / 10_000n) * 10_000n;
  return {
    price: toCent((cost * BigInt(10_000 + margin)) / 10_000n),
    floor: toCent((cost * BigInt(10_000 + carrier.minMarginBps)) / 10_000n),
    etaMinutes:
      carrier.readinessMinutes + Math.round((lane.distanceKm / carrier.averageSpeedKmh) * 60),
  };
}

// Loads are remembered so a counter-offer can be priced against the same floor.
const seenLoads = new Map<string, Load>();

app.get('/health', (_req, res) => send(res, { ok: true, service: 'bilty-carriers' }));

app.get('/carriers', (_req, res) =>
  send(
    res,
    FLEET.map((c) => ({
      ensName: c.ensName,
      address: c.account.address,
      endpoint: c.endpoint,
      sizes: c.sizes,
      description: `${c.label}: ${c.description}`,
      ...(c.hederaAccountId ? { hederaAccountId: c.hederaAccountId } : {}),
    })),
  ),
);

app.get('/carriers/:id', (req, res) => {
  const carrier = carrierFrom(req);
  if (!carrier) return send(res, { error: 'Unknown carrier' }, 404);
  return send(res, {
    ensName: carrier.ensName,
    address: carrier.account.address,
    hederaAccountId: carrier.hederaAccountId ?? null,
    personality: carrier.label,
    description: carrier.description,
    truck: carrier.truck,
    sizes: carrier.sizes,
    marginBps: carrier.marginBps,
  });
});

app.post('/carriers/:id/loads', async (req, res) => {
  const carrier = carrierFrom(req);
  if (!carrier) return send(res, { error: 'Unknown carrier' }, 404);
  const load = req.body.load as Load;
  const replyBy = Number(req.body.replyBy ?? Date.now() + 15_000);
  if (!carrier.sizes.includes(load.size)) return send(res, { decline: `No ${load.size} trucks` });
  const quote = pricing(carrier, load);
  if (!quote) return send(res, { decline: 'Lane not served' });
  seenLoads.set(load.id, load);

  const [min, max] = carrier.thinkMs;
  const think = Math.min(
    min + Math.random() * (max - min),
    Math.max(0, replyBy - Date.now() - 1_500),
  );
  await sleep(think);

  const bid = {
    loadId: load.id,
    carrierName: carrier.ensName,
    price: quote.price,
    etaMinutes: quote.etaMinutes,
    expiresAt: Date.now() + 10 * 60_000,
  };
  const signature = await carrier.account.signTypedData({
    domain: AGENT_DOMAIN,
    types: BID_TYPES,
    primaryType: 'Bid',
    message: { ...bid, expiresAt: BigInt(bid.expiresAt) },
  });
  console.log(`[${carrier.id}] bid ${bid.price} on ${load.id}`);
  return send(res, { bid, signature });
});

app.post('/carriers/:id/counter', async (req, res) => {
  const carrier = carrierFrom(req);
  if (!carrier) return send(res, { error: 'Unknown carrier' }, 404);
  const load = (req.body.load as Load | undefined) ?? seenLoads.get(String(req.body.loadId));
  if (!load) return send(res, { error: 'Unknown load' }, 404);
  const quote = pricing(carrier, load);
  if (!quote) return send(res, { error: 'Lane not served' }, 400);
  const target = BigInt(String(req.body.target));
  const accept = target >= quote.floor;
  await sleep(1_000 + Math.random() * 2_000);

  const reply = {
    loadId: load.id,
    carrierName: carrier.ensName,
    accept,
    price: accept ? target : quote.price,
    expiresAt: Date.now() + 10 * 60_000,
  };
  const signature = await carrier.account.signTypedData({
    domain: AGENT_DOMAIN,
    types: COUNTER_REPLY_TYPES,
    primaryType: 'CounterReply',
    message: { ...reply, expiresAt: BigInt(reply.expiresAt) },
  });
  console.log(`[${carrier.id}] counter ${target} on ${load.id}: ${accept ? 'accept' : 'hold'}`);
  return send(res, { reply, signature });
});

app.post('/carriers/:id/awards', (req, res) => {
  const carrier = carrierFrom(req);
  if (!carrier) return send(res, { error: 'Unknown carrier' }, 404);
  console.log(`[${carrier.id}] won ${String(req.body.jobId)} at ${String(req.body.price)}`);
  return send(res, { ok: true });
});

/** Escrow is funded: send the truck, then confirm pickup with a signed message. */
app.post('/carriers/:id/funded', (req, res) => {
  const carrier = carrierFrom(req);
  if (!carrier) return send(res, { error: 'Unknown carrier' }, 404);
  const jobId = String(req.body.jobId);
  const containerNo = String(req.body.containerNo);
  const broker = String(req.body.broker);
  setTimeout(() => {
    void (async () => {
      const pickedUpAt = Date.now();
      const signature = await carrier.account.signTypedData({
        domain: AGENT_DOMAIN,
        types: PICKUP_TYPES,
        primaryType: 'Pickup',
        message: {
          jobId,
          carrierName: carrier.ensName,
          containerNo,
          pickedUpAt: BigInt(pickedUpAt),
        },
      });
      const response = await fetch(`${broker}/jobs/${jobId}/pickup`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ carrierName: carrier.ensName, containerNo, pickedUpAt, signature }),
      });
      console.log(`[${carrier.id}] pickup ${jobId}: ${response.status}`);
    })().catch((error: Error) => console.error(`[${carrier.id}] pickup failed:`, error.message));
  }, carrier.pickupDelayMs);
  return send(res, { ok: true, pickupInMs: carrier.pickupDelayMs });
});

const port = Number(process.env['PORT'] ?? process.env['CARRIERS_PORT'] ?? 4100);
app.listen(port, () => {
  console.log(`Bilty carriers on ${PUBLIC_URL} (port ${port})`);
  for (const c of FLEET) console.log(`  ${c.ensName} ${c.account.address} ${c.label}`);
});
