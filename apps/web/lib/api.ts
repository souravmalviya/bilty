// Small client for the broker API.
import type { BrokerConfig, CarrierInfo, LedgerLine, Pnl, Shipment } from './types';

/** The broker API. NEXT_PUBLIC_BROKER_URL wins; production builds otherwise use the live broker. */
export const BROKER_URL = (
  process.env.NEXT_PUBLIC_BROKER_URL ||
  (process.env.NODE_ENV === 'production'
    ? 'https://bilty-broker.onrender.com'
    : 'http://localhost:4000')
).replace(/\/$/, '');

async function call<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const response = await fetch(`${BROKER_URL}${path}`, {
    method: init?.method ?? 'GET',
    headers: { 'content-type': 'application/json' },
    ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    cache: 'no-store',
  });
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status})`);
  return body as T;
}

export const api = {
  config: () => call<BrokerConfig>('/config'),
  loads: () => call<Shipment[]>('/loads'),
  load: (id: string) => call<Shipment>(`/loads/${id}`),
  postLoad: (body: Record<string, unknown>) => call<Shipment>('/loads', { method: 'POST', body }),
  approve: (id: string) => call<Shipment>(`/loads/${id}/approve`, { method: 'POST' }),
  fundDemo: (id: string) => call<Shipment>(`/jobs/${id}/fund`, { method: 'POST' }),
  funded: (id: string, tx: string) =>
    call<Shipment>(`/jobs/${id}/funded`, { method: 'POST', body: { tx } }),
  podDemo: (id: string) => call<Shipment>(`/jobs/${id}/pod/demo`, { method: 'POST' }),
  pod: (id: string, body: { containerNo: string; deliveredAt: number; signature: string }) =>
    call<Shipment>(`/jobs/${id}/pod`, { method: 'POST', body }),
  refund: (id: string) => call<Shipment>(`/jobs/${id}/refund`, { method: 'POST' }),
  pnl: () => call<Pnl>('/pnl'),
  ledger: () => call<LedgerLine[]>('/ledger'),
  agents: () => call<{ broker: Record<string, unknown>; carriers: CarrierInfo[] }>('/agents'),
  setRunway: (days: number | null) =>
    call<Pnl>('/admin/runway', { method: 'POST', body: { days } }),
  clearBoard: () => call<{ removed: number }>('/admin/clear-board', { method: 'POST' }),
};
