// Adaptive pricing: the broker's fee and behaviour follow its runway (treasury / average daily cost).
// Low runway raises the fee and cuts optional spending; very low runway pauses new loads.
import type { Bps } from './types.js';

export type PricingTier = 'healthy' | 'tight' | 'critical' | 'paused';

export interface TierPolicy {
  tier: PricingTier;
  feeBps: Bps;
  /** Buy optional paid data (x402) for quotes. */
  optionalSpend: boolean;
  /** Use the LLM for messages; otherwise template text. */
  useLlm: boolean;
  acceptNewLoads: boolean;
}

export const TIERS: Record<PricingTier, TierPolicy> = {
  healthy: {
    tier: 'healthy',
    feeBps: 500,
    optionalSpend: true,
    useLlm: true,
    acceptNewLoads: true,
  },
  tight: { tier: 'tight', feeBps: 750, optionalSpend: false, useLlm: true, acceptNewLoads: true },
  critical: {
    tier: 'critical',
    feeBps: 1_000,
    optionalSpend: false,
    useLlm: false,
    acceptNewLoads: true,
  },
  paused: {
    tier: 'paused',
    feeBps: 1_000,
    optionalSpend: false,
    useLlm: false,
    acceptNewLoads: false,
  },
};

/** Tier for a runway in days. `null` means no costs recorded yet, which counts as healthy. */
export function tierForRunway(runwayDays: number | null): TierPolicy {
  if (runwayDays === null || runwayDays >= 14) return TIERS.healthy;
  if (runwayDays >= 7) return TIERS.tight;
  if (runwayDays >= 3) return TIERS.critical;
  return TIERS.paused;
}
