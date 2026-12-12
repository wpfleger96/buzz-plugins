import { readRefreshMinutes, writeRefreshMinutes } from "./settings";
import { SignInError, type Usage } from "./usage";

export const PROVIDERS = [
  { id: "claude", name: "Claude Code" },
  { id: "codex", name: "Codex" },
] as const;
export type ProviderId = (typeof PROVIDERS)[number]["id"];

export type ProviderState = Readonly<{
  /** The last successful reading, kept when a later fetch fails. */
  usage: Usage | null;
  lastSuccessAt: number | null;
  error: string | null;
  /** The error means the CLI's stored sign-in must be refreshed. */
  needsSignIn: boolean;
}>;

export type Snapshot = Readonly<{
  providers: Readonly<Record<ProviderId, ProviderState>>;
  refreshing: boolean;
  refreshMinutes: number;
}>;

const EMPTY: ProviderState = { usage: null, lastSuccessAt: null, error: null, needsSignIn: false };

/** One shared cache that the page, the nav badge and the agent tool read. */
export function createStore(
  fetchers: Readonly<Record<ProviderId, () => Promise<Usage>>>,
  storage: Pick<Storage, "getItem" | "setItem">,
  now: () => number = Date.now,
) {
  let snapshot: Snapshot = {
    providers: { claude: EMPTY, codex: EMPTY },
    refreshing: false,
    refreshMinutes: readRefreshMinutes(storage),
  };
  const listeners = new Set<() => void>();
  let inFlight: Promise<void> | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let running = false;

  const update = (next: Partial<Snapshot>) => {
    snapshot = { ...snapshot, ...next };
    for (const listener of listeners) listener();
  };

  async function load(id: ProviderId): Promise<ProviderState> {
    const previous = snapshot.providers[id];
    try {
      return { usage: await fetchers[id](), lastSuccessAt: now(), error: null, needsSignIn: false };
    } catch (error) {
      return {
        ...previous,
        error: error instanceof Error ? error.message : String(error),
        needsSignIn: error instanceof SignInError,
      };
    }
  }

  function refresh(): Promise<void> {
    inFlight ??= (async () => {
      update({ refreshing: true });
      const [claude, codex] = await Promise.all([load("claude"), load("codex")]);
      inFlight = null;
      update({ providers: { claude, codex }, refreshing: false });
    })();
    return inFlight;
  }

  function schedule() {
    clearInterval(timer);
    if (running) timer = setInterval(() => void refresh(), snapshot.refreshMinutes * 60_000);
  }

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
      };
    },
    setRefreshMinutes(minutes: number) {
      writeRefreshMinutes(storage, minutes);
      update({ refreshMinutes: readRefreshMinutes(storage) });
      schedule();
    },
  };
}

export type Store = ReturnType<typeof createStore>;

/** The highest percent used across every known window, for the nav badge. */
export function highestPercentUsed(snapshot: Snapshot): number | null {
  const all = PROVIDERS.flatMap(({ id }) => snapshot.providers[id].usage?.windows ?? []);
  return all.length ? Math.max(...all.map((w) => w.usedPercent)) : null;
}

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

/** What `subscription_usage_get` returns to agents. */
export function usageReport(snapshot: Snapshot) {
  return Object.fromEntries(
    PROVIDERS.map(({ id, name }) => {
      const { usage, lastSuccessAt, error, needsSignIn } = snapshot.providers[id];
      const status = error ? (usage ? "stale" : "error") : usage ? "ok" : "loading";
      return [
        id,
        {
          name,
          status,
          lastSuccessAt: iso(lastSuccessAt),
          error,
          needsSignIn,
          windows: (usage?.windows ?? []).map((w) => ({
            label: w.label,
            usedPercent: w.usedPercent,
            resetsAt: iso(w.resetsAt),
          })),
        },
      ];
    }),
  );
}
