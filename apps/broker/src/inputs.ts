// Inputs the broker buys from other agents over x402. Today: a verified HBAR-USDC price from
// another team's price feed, used to value the broker's HBAR treasury when computing runway.
// Bought at most every 30 minutes and only when the pricing tier allows optional spending.
import { formatUsdc } from '@bilty/shared';
import { config } from './config.js';
import { store } from './store.js';
import { buyData } from './x402.js';

const EVERY_MS = 30 * 60_000;
let lastAttempt = 0;
let latest: { usdPerHbar: number; at: number; source: string } | null = null;

/** Finds the first plausible price field in an unknown JSON shape. */
function findPrice(value: unknown, depth = 0): number | null {
  if (depth > 3 || value === null || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  for (const key of ['price', 'mid', 'median', 'value', 'rate', 'usd']) {
    const n = Number(record[key]);
    if (Number.isFinite(n) && n > 0 && n < 1_000) return n;
  }
  for (const nested of Object.values(record)) {
    const found = findPrice(nested, depth + 1);
    if (found !== null) return found;
  }
  return null;
}

export async function maybeBuyHbarPrice(jobId?: string): Promise<void> {
  if (!config.X402_PRICE_FEED_URL || Date.now() - lastAttempt < EVERY_MS) return;
  lastAttempt = Date.now();
  try {
    const purchase = await buyData(config.X402_PRICE_FEED_URL, 'HBAR-USDC price feed', jobId);
    const price = findPrice(purchase.data);
    const source = new URL(config.X402_PRICE_FEED_URL).host;
    if (price !== null) latest = { usdPerHbar: price, at: Date.now(), source };
    if (jobId) {
      store.addEvent(jobId, {
        type: 'X402_PURCHASE',
        text: `Broker bought the HBAR price from ${source} over x402 for ${purchase.asset === 'USDC' ? `${formatUsdc(purchase.amount)} USDC` : `${purchase.amount} tinybars`}${price !== null ? ` (1 HBAR = ${price} USD)` : ''}.`,
        ...(purchase.tx ? { tx: purchase.tx } : {}),
      });
    }
  } catch (error) {
    console.error('[inputs] price feed purchase failed:', (error as Error).message);
  }
}

/** The bought HBAR price if it is less than two hours old. */
export function boughtHbarPrice(): { usdPerHbar: number; source: string } | null {
  return latest && Date.now() - latest.at < 2 * 3_600_000 ? latest : null;
}
