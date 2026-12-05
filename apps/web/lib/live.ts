'use client';
// Live data from the broker: one shared Server-Sent Events connection feeds every component.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { api, BROKER_URL } from './api';
import type { Shipment } from './types';

interface LiveState {
  shipments: Map<string, Shipment>;
  connected: boolean;
  ledgerTick: number;
  loaded: boolean;
}

let state: LiveState = { shipments: new Map(), connected: false, ledgerTick: 0, loaded: false };
const listeners = new Set<() => void>();
let source: EventSource | null = null;

function set(change: Partial<LiveState>) {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

function upsert(shipment: Shipment) {
  const next = new Map(state.shipments);
  next.set(shipment.id, shipment);
  set({ shipments: next });
}

function start() {
  if (source || typeof window === 'undefined') return;
  source = new EventSource(`${BROKER_URL}/events`);
  source.addEventListener('shipment', (event) =>
    upsert(JSON.parse((event as MessageEvent).data) as Shipment),
  );
  source.addEventListener('ledger', () => set({ ledgerTick: state.ledgerTick + 1 }));
  source.onopen = () => set({ connected: true });
  source.onerror = () => set({ connected: false });
  api
    .loads()
    .then((list) => {
      const next = new Map(state.shipments);
      for (const s of list) if (!next.has(s.id)) next.set(s.id, s);
      set({ shipments: next, loaded: true });
    })
    .catch(() => set({ loaded: true }));
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const serverState: LiveState = {
  shipments: new Map(),
  connected: false,
  ledgerTick: 0,
  loaded: false,
};

export function useLive(): LiveState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => serverState,
  );
}

export function useShipments(): { shipments: Shipment[]; loaded: boolean; connected: boolean } {
  const live = useLive();
  const shipments = [...live.shipments.values()].sort(
    (a, b) => b.load.createdAt - a.load.createdAt,
  );
  return { shipments, loaded: live.loaded, connected: live.connected };
}

export function useShipment(id: string): { shipment: Shipment | undefined; error: string | null } {
  const live = useLive();
  const [error, setError] = useState<string | null>(null);
  const shipment = live.shipments.get(id);
  useEffect(() => {
    if (shipment) return;
    api
      .load(id)
      .then(upsert)
      .catch((e: Error) => setError(e.message));
  }, [id, shipment]);
  return { shipment, error };
}

export function rememberShipment(shipment: Shipment) {
  upsert(shipment);
}

/** Re-fetches `load` on mount, every `ms`, and whenever a ledger line arrives. */
export function useRefreshing<T>(
  load: () => Promise<T>,
  ms = 20_000,
): { data: T | null; error: string | null; reload: () => void } {
  const { ledgerTick } = useLive();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    const run = () =>
      load()
        .then((value) => alive && (setData(value), setError(null)))
        .catch((e: Error) => alive && setError(e.message));
    run();
    const timer = setInterval(run, ms);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [ledgerTick, tick, ms]);
  return { data, error, reload: () => setTick((t) => t + 1) };
}

export function useNow(ms = 1_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}
