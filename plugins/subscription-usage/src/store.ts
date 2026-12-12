import type { Host } from "./http";
import type { Provider } from "./provider";
import { readEnabled, readRefreshMinutes, type SettingsStorage, writeEnabled, writeRefreshMinutes } from "./settings";
import { SignInError, type Usage } from "./usage";

export type ProviderState = Readonly<{
  /** The last successful reading, kept when a later fetch fails. */
  usage: Usage | null;
  lastSuccessAt: number | null;
  error: string | null;
  /** The error means the CLI's stored sign-in must be refreshed. */
  needsSignIn: boolean;
}>;

/** A registered provider, with its state when it's turned on. */
export type ProviderView = Readonly<{ id: string; name: string; state: ProviderState | null }>;

export type Snapshot = Readonly<{
  providers: readonly ProviderView[];
  refreshing: boolean;
  refreshMinutes: number;
}>;

/** An enabled provider. Turning it off drops the entry, so a fetch that
 * finishes later sees a different entry (or none) and discards its result. */
type Entry = { state: ProviderState; inFlight: Promise<void> | null; controller: AbortController };

const EMPTY: ProviderState = { usage: null, lastSuccessAt: null, error: null, needsSignIn: false };

/** One shared cache that the page, the nav badge and the agent tool read. */
export function createStore(
  providers: readonly Provider[],
  host: Host,
  storage: SettingsStorage,
  now: () => number = Date.now,
) {
  const entries = new Map<string, Entry>();
  const listeners = new Set<() => void>();
  let refreshMinutes = readRefreshMinutes(storage);
  let timer: ReturnType<typeof setInterval> | undefined;
  let running = false;
  let snapshot!: Snapshot;

  const publish = () => {
    snapshot = {
      providers: providers.map(({ id, name }) => ({ id, name, state: entries.get(id)?.state ?? null })),
      refreshing: [...entries.values()].some((entry) => entry.inFlight),
      refreshMinutes,
    };
    for (const listener of listeners) listener();
  };

  const newEntry = (): Entry => ({ state: EMPTY, inFlight: null, controller: new AbortController() });

  function load(provider: Provider, entry: Entry): Promise<void> {
    entry.inFlight ??= (async () => {
      let next: ProviderState;
      try {
        next = { usage: await provider.fetch(host, now(), entry.controller.signal), lastSuccessAt: now(), error: null, needsSignIn: false };
      } catch (error) {
        next = { ...entry.state, error: error instanceof Error ? error.message : String(error), needsSignIn: error instanceof SignInError };
      }
      entry.inFlight = null;
      if (entries.get(provider.id) !== entry) return;
      entry.state = next;
      publish();
    })();
    publish();
    return entry.inFlight;
  }

  function refresh(): Promise<void> {
    return Promise.all(
      providers.flatMap((provider) => {
        const entry = entries.get(provider.id);
        return entry ? [load(provider, entry)] : [];
      }),
    ).then(() => undefined);
  }

  function schedule() {
    clearInterval(timer);
    if (running) timer = setInterval(() => void refresh(), refreshMinutes * 60_000);
  }

  for (const { id } of providers) if (readEnabled(storage, id)) entries.set(id, newEntry());
  publish();

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    refresh,
    /** Refreshes now and then on the interval; returns the stop function. */
    start() {
      running = true;
      schedule();
      void refresh();
      return () => {
        running = false;
        schedule();
        for (const entry of entries.values()) entry.controller.abort();
        entries.clear();
      };
    },
    setRefreshMinutes(minutes: number) {
      writeRefreshMinutes(storage, minutes);
      refreshMinutes = readRefreshMinutes(storage);
      schedule();
      publish();
    },
    setEnabled(id: string, enabled: boolean) {
      const provider = providers.find((p) => p.id === id);
      if (!provider) return;
      writeEnabled(storage, id, enabled);
      const entry = entries.get(id);
      if (enabled && !entry) {
        const fresh = newEntry();
        entries.set(id, fresh);
        void load(provider, fresh);
      } else if (!enabled && entry) {
        entry.controller.abort();
        entries.delete(id);
        publish();
      }
    },
  };
}

export type Store = ReturnType<typeof createStore>;

/** The highest percent used across every enabled provider's windows, for the nav badge. */
export function highestPercentUsed(snapshot: Snapshot): number | null {
  const all = snapshot.providers.flatMap((p) => p.state?.usage?.windows ?? []);
  return all.length ? Math.max(...all.map((w) => w.usedPercent)) : null;
}

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

/** What `subscription_usage_get` returns to agents: enabled providers only. */
export function usageReport(snapshot: Snapshot) {
  return Object.fromEntries(
    snapshot.providers.flatMap(({ id, name, state }) => {
      if (!state) return [];
      const { usage, lastSuccessAt, error, needsSignIn } = state;
      const status = error ? (usage ? "stale" : "error") : usage ? "ok" : "loading";
      const windows = (usage?.windows ?? []).map((w) => ({ label: w.label, usedPercent: w.usedPercent, resetsAt: iso(w.resetsAt) }));
      return [[id, { name, status, lastSuccessAt: iso(lastSuccessAt), error, needsSignIn, windows }]];
    }),
  );
}
