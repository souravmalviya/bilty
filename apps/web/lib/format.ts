// Display helpers. Money stays bigint; INR is shown only at a clearly labelled demo rate.
import { formatUsdc, hashscanUrl } from '@bilty/shared';
import type { JobStatus } from './types';

export const INR_PER_USDC = Number(process.env.NEXT_PUBLIC_INR_PER_USDC ?? 85);

export function usdc(minor: string | bigint | undefined | null): string {
  if (minor === undefined || minor === null || minor === '') return '-';
  return formatUsdc(BigInt(minor));
}

/** Whole rupees at the demo rate, for orientation only. */
export function inr(minor: string | bigint | undefined | null): string {
  if (minor === undefined || minor === null || minor === '') return '-';
  const rupees = (BigInt(minor) * BigInt(INR_PER_USDC)) / 1_000_000n;
  return `₹${rupees.toLocaleString('en-IN')}`;
}

export function hbar(tinybars: string | bigint): string {
  const value = BigInt(tinybars);
  const whole = value / 100_000_000n;
  const frac = ((value % 100_000_000n) / 1_000_000n).toString().padStart(2, '0');
  return `${whole.toLocaleString('en-US')}.${frac}`;
}

export function shortAddress(address: string | undefined | null): string {
  if (!address) return '-';
  return address.length > 14 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}

export function timeAgo(ts: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86_400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86_400)}d ago`;
}

export function clock(ts: number | undefined): string {
  if (!ts) return '-';
  return new Date(ts).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const txUrl = (tx: string) => hashscanUrl('transaction', tx);
export const accountUrl = (id: string) => hashscanUrl('account', id);
export const topicUrl = (id: string) => hashscanUrl('topic', id);
export const contractUrl = (id: string) => hashscanUrl('contract', id);

export type Tone = 'saffron' | 'go' | 'stop' | 'info' | 'warn' | 'muted';

export const STATUS: Record<JobStatus, { label: string; tone: Tone; live?: boolean }> = {
  POSTED: { label: 'Posted', tone: 'muted', live: true },
  BIDDING: { label: 'Bidding', tone: 'saffron', live: true },
  COUNTER: { label: 'Counter-offer', tone: 'saffron', live: true },
  NEEDS_APPROVAL: { label: 'Needs approval', tone: 'warn' },
  AWARDING: { label: 'Creating escrow job', tone: 'info', live: true },
  AWARDED: { label: 'Awaiting funding', tone: 'info' },
  REJECTED: { label: 'No award', tone: 'stop' },
  FUNDED: { label: 'Truck on the way', tone: 'info', live: true },
  PICKED_UP: { label: 'In transit', tone: 'saffron', live: true },
  DELIVERED: { label: 'Delivered', tone: 'go' },
  PAID: { label: 'Paid', tone: 'go' },
  REFUNDED: { label: 'Refunded', tone: 'muted' },
  DISPUTED: { label: 'Disputed', tone: 'stop' },
};

/** Short display name: c1.carriers.bilty.eth stays whole; this only trims very long names. */
export function ensShort(name: string): string {
  return name.length > 28 ? `${name.slice(0, 26)}…` : name;
}

/** Older LLM ledger notes name the model id in brackets; the dashboard shows purpose and tokens only. */
export function ledgerNote(note: string): string {
  return note.replace(/\s*\([\w.-]+\/[\w.-]+\)/, '');
}
