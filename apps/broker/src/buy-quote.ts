// Buys one lane quote from the broker over x402, exactly as another team's agent would.
// Pays with BUYER_ACCOUNT_ID / BUYER_PRIVATE_KEY, or falls back to the demo shipper (internal payment).
// Usage: npm run buy:quote -w @bilty/broker [-- <broker-url> <from> <to> <size>]
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { x402Client } from '@x402/core/client';
import { decodePaymentResponseHeader } from '@x402/core/http';
import { wrapFetchWithPayment } from '@x402/fetch';
import { createClientHederaSigner, PrivateKey } from '@x402/hedera';
import { ExactHederaScheme } from '@x402/hedera/exact/client';

loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const [brokerArg, from = 'JNPT', to = 'BHIWANDI', size = '40ft'] = process.argv.slice(2);
const broker = (brokerArg ?? process.env['PUBLIC_BROKER_URL'] ?? 'http://localhost:4000').replace(
  /\/$/,
  '',
);
const accountId = process.env['BUYER_ACCOUNT_ID'] ?? process.env['SHIPPER_ACCOUNT_ID'];
const rawKey = process.env['BUYER_PRIVATE_KEY'] ?? process.env['SHIPPER_PRIVATE_KEY'];
if (!accountId || !rawKey) throw new Error('Set BUYER_ACCOUNT_ID and BUYER_PRIVATE_KEY in .env');

const clean = rawKey.trim().replace(/^0x/i, '').toLowerCase();
const der = '3030020100300706052b8104000a04220420';
const key = PrivateKey.fromStringECDSA(clean.startsWith(der) ? clean.slice(der.length) : clean);

const signer = createClientHederaSigner(accountId, key, { network: 'hedera:testnet' });
const pay = wrapFetchWithPayment(
  fetch,
  new x402Client().register('hedera:testnet', new ExactHederaScheme(signer)),
);

const url = `${broker}/quote?from=${from}&to=${to}&size=${size}`;
console.log(`Buying ${url} as ${accountId}`);
const response = await pay(url);
const header =
  response.headers.get('PAYMENT-RESPONSE') ?? response.headers.get('X-PAYMENT-RESPONSE');
const settlement = header ? decodePaymentResponseHeader(header) : null;
console.log(`HTTP ${response.status}`);
console.log(JSON.stringify(await response.json(), null, 2));
if (settlement?.transaction) {
  const txId = settlement.transaction.replace('@', '-').replace(/\.(\d+)$/, '-$1');
  console.log(`Paid: https://hashscan.io/testnet/transaction/${txId}`);
}
