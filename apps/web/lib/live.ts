'use client';
// Live data from the broker: one shared Server-Sent Events connection feeds every component.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { api, BROKER_URL } from './api';
import type { Shipment } from './types';

interface LiveState {
  shipments: Map<string, Shipment>;
  connected: boolean;
  /** The feed has been down for a few seconds: the broker is asleep or redeploying. */
  waking: boolean;
  ledgerTick: number;
  loaded: boolean;
}

let state: LiveState = {
  shipments: new Map(),
  connected: false,
  waking: false,
  ledgerTick: 0,
  loaded: false,
};
const listeners = new Set<() => void>();
let source: EventSource | null = null;
let started = false;
let opened = false;
let retryMs = 2_000;
let wakeTimer: ReturnType<typeof setTimeout> | null = null;

function set(change: Partial<LiveState>) {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

function upsert(shipment: Shipment) {
  const next = new Map(state.shipments);
  next.set(shipment.id, shipment);
  set({ shipments: next });
}

/** Loads the board. After a reconnect the list replaces what we had, since events were missed. */
function loadBoard(replace: boolean) {
  api
    .loads()
    .then((list) => {
      const next = new Map(state.shipments);
      for (const s of list) if (replace || !next.has(s.id)) next.set(s.id, s);
      set({ shipments: next, loaded: true });
    })
    .catch(() => set({ loaded: true }));
}

function down() {
  if (state.connected) set({ connected: false });
  wakeTimer ??= setTimeout(() => set({ waking: true }), 4_000);
}

function connect() {
  source = new EventSource(`${BROKER_URL}/events`);
  source.addEventListener('shipment', (event) =>
    upsert(JSON.parse((event as MessageEvent).data) as Shipment),
  );
  source.addEventListener('ledger', () => set({ ledgerTick: state.ledgerTick + 1 }));
  source.addEventListener('cleared', () => set({ shipments: new Map() }));
  source.onopen = () => {
    if (wakeTimer) clearTimeout(wakeTimer);
    wakeTimer = null;
    retryMs = 2_000;
    const reconnected = opened;
    opened = true;
    set({ connected: true, waking: false });
    if (reconnected) loadBoard(true);
  };
  source.onerror = () => {
    down();
    // The browser retries a dropped stream by itself, but gives up for good when the server
    // answers with an error page, which Render does while it wakes or redeploys the broker.
    if (source?.readyState === EventSource.CLOSED) {
      source.close();
      source = null;
      void fetch(`${BROKER_URL}/health`).catch(() => null);
      setTimeout(connect, retryMs);
      retryMs = Math.min(retryMs * 2, 30_000);
    }
  };
}

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  down();
  connect();
  loadBoard(false);
}

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const serverState: LiveState = {
  shipments: new Map(),
  connected: false,
  waking: false,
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
