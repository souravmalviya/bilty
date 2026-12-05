// x402 on Hedera testnet through the Blocky402 facilitator.
// Revenue: other agents pay per call for GET /quote. Each settled payment becomes a REV line,
// marked external when the payer is not one of the builder's own wallets.
// Cost: the broker can pay for its own inputs (data from another agent's x402 service).
import { HTTPFacilitatorClient } from '@x402/core/server';
import { x402Client } from '@x402/core/client';
import { decodePaymentResponseHeader } from '@x402/core/http';
import { paymentMiddleware, x402ResourceServer } from '@x402/express';
import { bazaarResourceServerExtension, declareDiscoveryExtension } from '@x402/extensions/bazaar';
import { wrapFetchWithPayment } from '@x402/fetch';
// @x402/hedera bundles its own Hedera SDK copy, so its PrivateKey must be used for its signer.
import { createClientHederaSigner, PrivateKey } from '@x402/hedera';
import { ExactHederaScheme as ExactHederaClientScheme } from '@x402/hedera/exact/client';
import { ExactHederaScheme } from '@x402/hedera/exact/server';
import type { RequestHandler } from 'express';
import { parseUsdc } from '@bilty/shared';
import { config, toRawKey } from './config.js';
import { record } from './ledger.js';

const NETWORK = 'hedera:testnet';

export function quotePrice(): { asset: string; amount: string } {
  return config.QUOTE_ASSET === 'USDC'
    ? { asset: config.USDC_TOKEN_ID, amount: parseUsdc(config.QUOTE_PRICE_USDC).toString() }
    : { asset: '0.0.0', amount: (parseUsdc(config.QUOTE_PRICE_HBAR) * 100n).toString() };
}

export function quotePaywall(): RequestHandler {
  const facilitator = new HTTPFacilitatorClient({ url: config.X402_FACILITATOR_URL });
  const server = new x402ResourceServer(facilitator).register(
    NETWORK,
    new ExactHederaScheme({
      defaultAssets: { [NETWORK]: { asset: config.USDC_TOKEN_ID, decimals: 6 } },
    }),
  );
  server.registerExtension(bazaarResourceServerExtension);
  server.onAfterSettle(async (context) => {
    const payer = context.result.payer ?? 'unknown';
    const price = quotePrice();
    await record({
      type: 'REV',
      kind: 'x402_quote',
      amount: BigInt(context.requirements.amount ?? price.amount),
      asset: price.asset === '0.0.0' ? 'HBAR' : 'USDC',
      counterparty: payer,
      external: !config.isOwnWallet(payer),
      tx: context.result.transaction || null,
      note: 'GET /quote',
    });
  });

  return paymentMiddleware(
    {
      'GET /quote': {
        accepts: {
          scheme: 'exact',
          network: NETWORK,
          payTo: config.BROKER_ACCOUNT_ID,
          price: quotePrice(),
          maxTimeoutSeconds: 120,
        },
        description:
          'Freight lane rate estimate for moving a 20ft or 40ft container in India (port to factory), from the Bilty broker agent.',
        mimeType: 'application/json',
        serviceName: 'Bilty lane quotes',
        tags: ['freight', 'logistics', 'india', 'quotes'],
        extensions: declareDiscoveryExtension({
          input: { from: 'JNPT', to: 'BHIWANDI', size: '40ft' },
          inputSchema: {
            type: 'object',
            properties: {
              from: { type: 'string', description: 'Pickup code: JNPT, CHENNAI or MUNDRA' },
              to: {
                type: 'string',
                description: 'Drop code: BHIWANDI, CHAKAN, SRIPERUMBUDUR or AHMEDABAD',
              },
              size: { type: 'string', enum: ['20ft', '40ft'] },
            },
            required: ['from', 'to', 'size'],
          },
          output: {
            example: {
              lane: { from: 'JNPT', to: 'BHIWANDI', distanceKm: 55 },
              size: '40ft',
              carrierPrice: { typical: { usdc: '1.63' } },
              brokerFeeBps: 500,
            },
          },
        }),
      },
    },
    server,
  );
}

// ---------- Paying for inputs ----------

let paidFetch:
  ((input: Parameters<typeof fetch>[0], init?: RequestInit) => Promise<Response>) | null = null;

/** The payment requirements the client chose for the last purchase (amount, asset, payee). */
let lastChosen: { amount: string; asset: string; payTo: string } | null = null;

function payingFetch() {
  if (!paidFetch) {
    const signer = createClientHederaSigner(
      config.BROKER_ACCOUNT_ID,
      PrivateKey.fromStringECDSA(toRawKey(config.BROKER_PRIVATE_KEY).slice(2)),
      { network: NETWORK },
    );
    const client = new x402Client().register(NETWORK, new ExactHederaClientScheme(signer));
    client.onAfterPaymentCreation(async (context) => {
      const r = context.selectedRequirements;
      lastChosen = { amount: String(r.amount), asset: String(r.asset), payTo: String(r.payTo) };
    });
    paidFetch = wrapFetchWithPayment(fetch, client);
  }
  return paidFetch;
}

export interface Purchase {
  data: unknown;
  amount: bigint;
  asset: 'USDC' | 'HBAR';
  seller: string;
  tx: string | null;
}

/** Buys from another agent's x402 endpoint and writes the cost to the ledger. */
export async function buyData(url: string, note: string, jobId?: string): Promise<Purchase> {
  lastChosen = null;
  const response = await payingFetch()(url);
  const header =
    response.headers.get('PAYMENT-RESPONSE') ?? response.headers.get('X-PAYMENT-RESPONSE');
  const settlement = header ? decodePaymentResponseHeader(header) : null;
  if (!response.ok) throw new Error(`Paid fetch ${url} returned ${response.status}`);
  const chosen = lastChosen as { amount: string; asset: string; payTo: string } | null;
  const purchase: Purchase = {
    data: await response.json(),
    amount: BigInt(chosen?.amount ?? '0'),
    asset: chosen?.asset === '0.0.0' ? 'HBAR' : 'USDC',
    seller: chosen?.payTo ?? new URL(url).host,
    tx: settlement?.transaction || null,
  };
  if (purchase.amount > 0n) {
    await record({
      type: 'COST',
      kind: 'x402_purchase',
      amount: purchase.amount,
      asset: purchase.asset,
      counterparty: purchase.seller,
      external: true,
      tx: purchase.tx,
      note: `${note} (${new URL(url).host})`,
      ...(jobId ? { jobId } : {}),
    });
  }
  return purchase;
}
