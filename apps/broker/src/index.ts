// Bilty broker HTTP service. Routes match specs/DESIGN.md section 11.
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  formatUsdc,
  hashscanUrl,
  LANES,
  parseUsdc,
  toJson,
  type ContainerSize,
} from '@bilty/shared';
import { agentCard, agentRegistration } from './agent.js';
import { config } from './config.js';
import { discoverCarriers, wakeCarriers } from './directory.js';
import { topicId } from './hedera.js';
import {
  finance,
  flushGas,
  ledgerEntries,
  ledgerEvents,
  loadLedgerFromHcs,
  setRunwayOverride,
} from './ledger.js';
import { llmEnabled, llmModel, llmProvider, parseLoadText } from './llm.js';
import {
  approve,
  confirmFunded,
  createShipment,
  deliverWithDemoReceiver,
  fundWithDemoShipper,
  MarketError,
  pickup,
  proofOfDelivery,
  refundJob,
} from './market.js';
import { laneQuote } from './quote.js';
import { store } from './store.js';
import { quotePaywall } from './x402.js';

const app = express();
// Hosting terminates HTTPS in front of the app: trust X-Forwarded-Proto so the x402 resource URL
// (and the bazaar listing) use https.
app.set('trust proxy', true);
app.use(cors({ exposedHeaders: ['PAYMENT-REQUIRED', 'PAYMENT-RESPONSE', 'X-PAYMENT-RESPONSE'] }));
app.use(express.json({ limit: '64kb' }));

const send = (res: Response, body: unknown, status = 200) =>
  res.status(status).type('application/json').send(toJson(body));

type Handler = (req: Request, res: Response) => Promise<unknown>;
const route = (handler: Handler) => (req: Request, res: Response, next: NextFunction) =>
  handler(req, res).catch(next);

// ---------- Discovery ----------

app.get('/health', (_req, res) =>
  send(res, { ok: true, service: 'bilty-broker', time: new Date().toISOString() }),
);
app.get('/.well-known/agent-card.json', (_req, res) => send(res, agentCard()));
app.get('/.well-known/agent-registration.json', (_req, res) => send(res, agentRegistration()));

app.get('/', (_req, res) =>
  send(res, {
    name: 'Bilty broker agent',
    ens: `broker.${config.ENS_PARENT_NAME}`,
    hederaAccount: config.BROKER_ACCOUNT_ID,
    agentCard: `${config.PUBLIC_BROKER_URL}/.well-known/agent-card.json`,
    paidQuote: `${config.PUBLIC_BROKER_URL}/quote?from=JNPT&to=BHIWANDI&size=40ft`,
    dashboard: config.PUBLIC_WEB_URL,
  }),
);

app.get('/config', (_req, res) =>
  send(res, {
    network: 'hedera:testnet',
    broker: {
      accountId: config.BROKER_ACCOUNT_ID,
      address: config.brokerAccount.address,
      ens: `broker.${config.ENS_PARENT_NAME}`,
    },
    escrow: config.escrowAddress ?? null,
    usdc: { tokenId: config.USDC_TOKEN_ID, address: config.usdcAddress },
    topics: {
      jobs: topicId('jobs') ?? null,
      ledger: topicId('ledger') ?? null,
      decisions: topicId('decisions') ?? null,
    },
    preview: config.PREVIEW_MODE,
    demo: {
      enabled: config.DEMO_MODE,
      shipper: config.shipperAccount
        ? { accountId: config.SHIPPER_ACCOUNT_ID, address: config.shipperAccount.address }
        : null,
      receiver: config.receiverAccount?.address ?? null,
    },
    directory: config.DIRECTORY_MODE,
    ensParent: config.ENS_PARENT_NAME,
    llm: { enabled: llmEnabled, provider: llmProvider, model: llmModel },
    auction: { windowMs: config.AUCTION_WINDOW_MS, counterWindowMs: config.COUNTER_WINDOW_MS },
    hashscan: { broker: hashscanUrl('account', config.BROKER_ACCOUNT_ID) },
  }),
);

app.get('/lanes', (_req, res) => send(res, LANES));

// ---------- Paid quote (x402) ----------

app.use(quotePaywall());
app.get(
  '/quote',
  route(async (req, res) => {
    const q = z
      .object({ from: z.string(), to: z.string(), size: z.enum(['20ft', '40ft']).default('40ft') })
      .safeParse(req.query);
    if (!q.success) return send(res, { error: 'Use ?from=JNPT&to=BHIWANDI&size=40ft' }, 400);
    const quote = await laneQuote(q.data.from, q.data.to, q.data.size);
    return quote ? send(res, quote) : send(res, { error: 'Unknown lane', lanes: LANES }, 404);
  }),
);

// ---------- Loads and jobs ----------

const LoadBody = z.union([
  z.object({ text: z.string().min(5).max(1_000) }),
  z.object({
    from: z.string(),
    to: z.string(),
    size: z.enum(['20ft', '40ft']),
    maxBudget: z.string(),
    pickupInHours: z.number().optional(),
    containerNo: z
      .string()
      .regex(/^[A-Z]{4}\d{7}$/)
      .optional(),
    shipperAddress: z
      .string()
      .regex(/^0x[0-9a-fA-F]{40}$/)
      .optional(),
    shipperAccountId: z.string().optional(),
    receiverAddress: z
      .string()
      .regex(/^0x[0-9a-fA-F]{40}$/)
      .optional(),
    approvalThreshold: z.string().optional(),
  }),
]);

app.post(
  '/loads',
  route(async (req, res) => {
    const body = LoadBody.safeParse(req.body);
    if (!body.success) return send(res, { error: 'Invalid load', issues: body.error.issues }, 400);
    if ('text' in body.data) {
      const { tier } = await finance();
      const draft = await parseLoadText(body.data.text, tier.useLlm);
      if (!draft)
        return send(res, { error: 'Could not understand the load. Please use the form.' }, 422);
      const shipment = createShipment({ ...draft, source: 'text', sourceText: body.data.text });
      return send(res, { ...shipment, parsedBy: draft.parsedBy }, 201);
    }
    const d = body.data;
    const shipment = createShipment({
      from: d.from,
      to: d.to,
      size: d.size as ContainerSize,
      maxBudget: parseUsdc(d.maxBudget),
      ...(d.pickupInHours !== undefined ? { pickupInHours: d.pickupInHours } : {}),
      ...(d.containerNo ? { containerNo: d.containerNo } : {}),
      ...(d.shipperAddress ? { shipperAddress: d.shipperAddress as `0x${string}` } : {}),
      ...(d.shipperAccountId ? { shipperAccountId: d.shipperAccountId } : {}),
      ...(d.receiverAddress ? { receiverAddress: d.receiverAddress as `0x${string}` } : {}),
      ...(d.approvalThreshold ? { approvalThreshold: parseUsdc(d.approvalThreshold) } : {}),
      source: 'form',
    });
    return send(res, shipment, 201);
  }),
);

app.get('/loads', (_req, res) => send(res, store.list()));
app.get('/loads/:id', (req, res) => {
  const shipment = store.get(req.params.id);
  return shipment ? send(res, shipment) : send(res, { error: 'Unknown load' }, 404);
});

app.post(
  '/loads/:id/approve',
  route(async (req, res) => send(res, await approve(String(req.params.id)))),
);
app.post(
  '/jobs/:id/fund',
  route(async (req, res) => send(res, await fundWithDemoShipper(String(req.params.id)))),
);
app.post(
  '/jobs/:id/funded',
  route(async (req, res) => {
    const tx = z.object({ tx: z.string() }).parse(req.body).tx;
    return send(res, await confirmFunded(String(req.params.id), tx));
  }),
);
app.post(
  '/jobs/:id/pickup',
  route(async (req, res) => {
    const body = z
      .object({
        carrierName: z.string(),
        containerNo: z.string(),
        pickedUpAt: z.number(),
        signature: z.string().regex(/^0x[0-9a-fA-F]+$/),
      })
      .parse(req.body);
    return send(
      res,
      await pickup(String(req.params.id), { ...body, signature: body.signature as `0x${string}` }),
    );
  }),
);
app.post(
  '/jobs/:id/pod',
  route(async (req, res) => {
    const body = z
      .object({
        containerNo: z.string(),
        deliveredAt: z.number(),
        signature: z.string().regex(/^0x[0-9a-fA-F]+$/),
      })
      .parse(req.body);
    return send(
      res,
      await proofOfDelivery(String(req.params.id), {
        ...body,
        signature: body.signature as `0x${string}`,
      }),
    );
  }),
);
app.post(
  '/jobs/:id/pod/demo',
  route(async (req, res) => send(res, await deliverWithDemoReceiver(String(req.params.id)))),
);
app.post(
  '/jobs/:id/refund',
  route(async (req, res) => send(res, await refundJob(String(req.params.id)))),
);

// ---------- Money ----------

app.get('/ledger', (_req, res) => send(res, ledgerEntries()));
app.get(
  '/pnl',
  route(async (_req, res) => {
    const f = await finance();
    return send(res, {
      ...f,
      runwayDays: Number.isFinite(f.runwayDays) ? f.runwayDays : null,
      display: {
        treasury: formatUsdc(f.treasuryUsd),
        dailyCost: formatUsdc(f.dailyCostUsd),
        revenue: formatUsdc(f.pnl.revenueUsd),
        cost: formatUsdc(f.pnl.costUsd),
        net: formatUsdc(f.pnl.netUsd),
        externalRevenue: formatUsdc(f.pnl.externalRevenueUsd),
      },
    });
  }),
);
app.post(
  '/admin/runway',
  route(async (req, res) => {
    if (!config.DEMO_MODE) return send(res, { error: 'Demo controls are off' }, 403);
    const days = z.object({ days: z.number().min(0).max(1_000).nullable() }).parse(req.body).days;
    setRunwayOverride(days);
    return send(res, await finance(true));
  }),
);

// Demo reset: empties the load board. Refused while a job holds USDC in escrow (funded or in
// transit), so a reset can never strand money; finish or refund those jobs first.
app.post(
  '/admin/clear-board',
  route(async (_req, res) => {
    if (!config.DEMO_MODE) return send(res, { error: 'Demo controls are off' }, 403);
    const locked = store.list().filter((s) => s.status === 'FUNDED' || s.status === 'PICKED_UP');
    if (locked.length > 0) {
      return send(
        res,
        {
          error: `Finish these jobs first, their USDC is still in escrow: ${locked.map((s) => s.id).join(', ')}`,
        },
        409,
      );
    }
    return send(res, { removed: store.clear() });
  }),
);

// ---------- Agents ----------

app.get(
  '/agents',
  route(async (_req, res) => {
    const carriers = await discoverCarriers().catch(() => []);
    return send(res, { broker: agentCard(), carriers });
  }),
);

// ---------- Live updates (SSE) ----------

app.get('/events', (req, res) => {
  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  });
  res.write(`event: hello\ndata: {}\n\n`);
  const onShipment = (shipment: unknown) =>
    res.write(`event: shipment\ndata: ${toJson(shipment)}\n\n`);
  const onLedger = (entry: unknown) => res.write(`event: ledger\ndata: ${toJson(entry)}\n\n`);
  const onCleared = () => res.write(`event: cleared\ndata: {}\n\n`);
  const ping = setInterval(() => res.write(`: ping\n\n`), 20_000);
  store.on('shipment', onShipment);
  store.on('cleared', onCleared);
  ledgerEvents.on('entry', onLedger);
  req.on('close', () => {
    clearInterval(ping);
    store.off('shipment', onShipment);
    store.off('cleared', onCleared);
    ledgerEvents.off('entry', onLedger);
  });
});

// ---------- Errors ----------

app.use((error: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof MarketError) return send(res, { error: error.message }, error.status);
  if (error instanceof z.ZodError)
    return send(res, { error: 'Invalid request', issues: error.issues }, 400);
  console.error('[broker]', error);
  return send(res, { error: error.message }, 500);
});

// Preview runs never touch the saved load board.
const restored = config.PREVIEW_MODE ? 0 : store.persistTo(config.DATA_FILE);

app.listen(config.PORT, () => {
  console.log(
    `Bilty broker on ${config.PUBLIC_BROKER_URL} (port ${config.PORT}), account ${config.BROKER_ACCOUNT_ID}`,
  );
  console.log(`Load board: ${restored} loads restored from ${config.DATA_FILE}`);
  loadLedgerFromHcs()
    .then((n) => console.log(`Ledger: ${n} lines loaded from HCS`))
    .catch((error: Error) => console.error('Ledger load failed:', error.message));
  setInterval(() => void flushGas().catch(() => undefined), 60_000);
  if (process.env['RENDER'] && config.PUBLIC_BROKER_URL.startsWith('https://')) keepAwake();
});

// Render's free plan puts a service to sleep after 15 idle minutes, and GitHub's scheduled
// keep-alive often runs hours late. On Render, the broker pings its own public URL and every
// carrier endpoint it discovers every 10 minutes, so visitors never wait for a cold start.
function keepAwake(): void {
  let carriers: Awaited<ReturnType<typeof discoverCarriers>> = [];
  const ping = async () => {
    void fetch(`${config.PUBLIC_BROKER_URL}/health`, { signal: AbortSignal.timeout(60_000) }).catch(
      () => null,
    );
    if (carriers.length === 0) carriers = await discoverCarriers().catch(() => []);
    await wakeCarriers(carriers);
  };
  void ping();
  setInterval(() => void ping().catch(() => undefined), 10 * 60_000);
}
