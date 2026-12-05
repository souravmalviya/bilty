// Lane rate estimates, sold to other agents over x402. Uses recent awarded prices on the lane
// when there are any, otherwise the lane cost model plus typical carrier margins.
import {
  findLane,
  formatUsdc,
  laneBaseCost,
  laneLabel,
  medianPrice,
  type ContainerSize,
  type UsdcMinor,
} from '@bilty/shared';
import { config } from './config.js';
import { finance } from './ledger.js';
import { store } from './store.js';

const scale = (amount: UsdcMinor, bps: number) => (amount * BigInt(bps)) / 10_000n;
const money = (amount: UsdcMinor) => ({ usdc: formatUsdc(amount), minor: amount.toString() });

export async function laneQuote(from: string, to: string, size: ContainerSize) {
  const lane = findLane(from, to);
  if (!lane) return null;
  const recent = store
    .list()
    .filter(
      (s) => s.job && s.load.from === lane.from && s.load.to === lane.to && s.load.size === size,
    )
    .slice(0, 10)
    .map((s) => s.job!.price);
  const base = laneBaseCost(lane.distanceKm, size);
  const typical = recent.length > 0 ? medianPrice(recent) : scale(base, 11_200);
  const low = recent.length > 0 ? recent.reduce((a, b) => (b < a ? b : a)) : scale(base, 10_400);
  const high = recent.length > 0 ? recent.reduce((a, b) => (b > a ? b : a)) : scale(base, 12_500);
  const { tier } = await finance();
  return {
    lane: {
      from: lane.from,
      to: lane.to,
      label: laneLabel(lane),
      distanceKm: lane.distanceKm,
      distanceIsApproximate: true,
    },
    size,
    currency: 'USDC',
    carrierPrice: { low: money(low), typical: money(typical), high: money(high) },
    brokerFeeBps: tier.feeBps,
    typicalTotal: money(typical + scale(typical, tier.feeBps)),
    basedOn: recent.length > 0 ? `${recent.length} recent awards on this lane` : 'lane cost model',
    network: 'hedera:testnet',
    book: `${config.PUBLIC_BROKER_URL}/loads`,
    quotedAt: new Date().toISOString(),
  };
}
