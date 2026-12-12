import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Host } from "../src/http";
import type { Provider } from "../src/provider";
import { createStore, highestPercentUsed, usageReport } from "../src/store";
import { SignInError, type Usage } from "../src/usage";
import { memoryStorage } from "./memory-storage";

const HOST = {} as Host;
const usage = (percent: number): Usage => ({
  windows: [{ label: "5-hour", usedPercent: percent, resetsAt: Date.UTC(2026, 11, 12, 21) }],
  thresholds: { warning: 75, critical: 90 },
});

/** A provider whose fetches resolve or reject only when the test says so. */
function manual(id: string) {
  const pending: { resolve(u: Usage): void; reject(e: Error): void }[] = [];
  const fetch = vi.fn((_host: Host, _now: number, _signal: AbortSignal) => new Promise<Usage>((resolve, reject) => pending.push({ resolve, reject })));
  return { provider: { id, name: id, fetch } satisfies Provider, fetch, pending };
}
const instant = (id: string, result: () => Promise<Usage>) => {
  const fetch = vi.fn(result);
  return { provider: { id, name: id, fetch } satisfies Provider, fetch };
};
const off = (...ids: string[]) => memoryStorage(Object.fromEntries(ids.map((id) => [`wpfleger96.subscription-usage.enabled.${id}`, "false"])));
const state = (store: ReturnType<typeof createStore>, id: string) => store.getSnapshot().providers.find((p) => p.id === id)!.state;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createStore", () => {
  it("test_successful_refresh_records_usage_and_time", async () => {
    const a = instant("a", async () => usage(12));
    const b = instant("b", async () => usage(30));
    const store = createStore([a.provider, b.provider], HOST, memoryStorage(), () => 1000);
    await store.refresh();
    expect(state(store, "a")).toEqual({ usage: usage(12), lastSuccessAt: 1000, error: null, needsSignIn: false });
    expect(highestPercentUsed(store.getSnapshot())).toBe(30);
  });

  it("test_failure_after_success_keeps_last_numbers_as_stale", async () => {
    let fail = false;
    const a = instant("a", async () => (fail ? Promise.reject(new SignInError("expired")) : usage(12)));
    const store = createStore([a.provider], HOST, memoryStorage(), () => 1000);
    await store.refresh();
    fail = true;
    await store.refresh();
    expect(state(store, "a")).toEqual({ usage: usage(12), lastSuccessAt: 1000, error: "expired", needsSignIn: true });
    expect(usageReport(store.getSnapshot()).a).toMatchObject({ status: "stale", needsSignIn: true, error: "expired" });
  });

  it("test_format_change_keeps_prior_reading_as_stale", async () => {
    let changed = false;
    const a = instant("a", async () => (changed ? Promise.reject(new Error("a usage response format changed: no Weekly limit")) : usage(12)));
    const store = createStore([a.provider], HOST, memoryStorage());
    await store.refresh();
    changed = true;
    await store.refresh();
    expect(usageReport(store.getSnapshot()).a).toMatchObject({
      status: "stale",
      error: "a usage response format changed: no Weekly limit",
      windows: [{ usedPercent: 12 }],
    });
  });

  it("test_failure_without_prior_success_reports_error_not_zero", async () => {
    const a = instant("a", async () => Promise.reject(new Error("HTTP 500")));
    const store = createStore([a.provider], HOST, memoryStorage());
    await store.refresh();
    expect(highestPercentUsed(store.getSnapshot())).toBeNull();
    expect(usageReport(store.getSnapshot()).a).toMatchObject({ status: "error", windows: [], lastSuccessAt: null });
  });

  it("test_report_before_first_fetch_is_loading", () => {
    const store = createStore([instant("a", async () => usage(1)).provider], HOST, memoryStorage());
    expect(usageReport(store.getSnapshot()).a).toMatchObject({ status: "loading", windows: [] });
  });

  it("test_concurrent_refreshes_share_one_fetch_per_provider", async () => {
    const a = instant("a", async () => usage(1));
    const store = createStore([a.provider], HOST, memoryStorage());
    await Promise.all([store.refresh(), store.refresh()]);
    expect(a.fetch).toHaveBeenCalledTimes(1);
  });

  it("test_slow_provider_does_not_hold_back_another", async () => {
    const slow = manual("slow");
    const fast = instant("fast", async () => usage(7));
    const store = createStore([slow.provider, fast.provider], HOST, memoryStorage());
    void store.refresh();
    await vi.advanceTimersByTimeAsync(0);
    expect(state(store, "fast")?.usage).toEqual(usage(7));
    expect(store.getSnapshot().refreshing).toBe(true);
  });

  it("test_initially_disabled_provider_is_never_fetched_or_reported", async () => {
    const a = instant("a", async () => usage(1));
    const b = instant("b", async () => usage(99));
    const store = createStore([a.provider, b.provider], HOST, off("b"));
    store.start();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(b.fetch).not.toHaveBeenCalled();
    expect(state(store, "b")).toBeNull();
    expect(Object.keys(usageReport(store.getSnapshot()))).toEqual(["a"]);
    expect(highestPercentUsed(store.getSnapshot())).toBe(1);
  });

  it("test_everything_disabled_gives_empty_output", async () => {
    const a = instant("a", async () => usage(1));
    const store = createStore([a.provider], HOST, off("a"));
    store.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.fetch).not.toHaveBeenCalled();
    expect(usageReport(store.getSnapshot())).toEqual({});
    expect(highestPercentUsed(store.getSnapshot())).toBeNull();
  });

  it("test_enabling_during_another_pending_fetch_starts_immediately", async () => {
    const slow = manual("slow");
    const b = instant("b", async () => usage(4));
    const store = createStore([slow.provider, b.provider], HOST, off("b"));
    void store.refresh();
    store.setEnabled("b", true);
    await vi.advanceTimersByTimeAsync(0);
    expect(b.fetch).toHaveBeenCalledTimes(1);
    expect(state(store, "b")?.usage).toEqual(usage(4));
  });

  it("test_disabling_aborts_the_pending_fetch_signal", () => {
    const a = manual("a");
    const store = createStore([a.provider], HOST, memoryStorage());
    void store.refresh();
    store.setEnabled("a", false);
    expect(a.fetch.mock.calls[0][2].aborted).toBe(true);
  });

  it("test_late_result_cannot_repopulate_disabled_provider", async () => {
    for (const settle of ["resolve", "reject"] as const) {
      const a = manual("a");
      const store = createStore([a.provider], HOST, memoryStorage());
      void store.refresh();
      store.setEnabled("a", false);
      if (settle === "resolve") a.pending[0].resolve(usage(50));
      else a.pending[0].reject(new Error("late"));
      await vi.advanceTimersByTimeAsync(0);
      expect(state(store, "a")).toBeNull();
    }
  });

  it("test_late_result_cannot_overwrite_re_enabled_provider", async () => {
    const a = manual("a");
    const store = createStore([a.provider], HOST, memoryStorage());
    void store.refresh();
    store.setEnabled("a", false);
    store.setEnabled("a", true);
    expect(a.fetch).toHaveBeenCalledTimes(2);
    a.pending[1].resolve(usage(20));
    a.pending[0].resolve(usage(80));
    await vi.advanceTimersByTimeAsync(0);
    expect(state(store, "a")?.usage).toEqual(usage(20));
  });

  it("test_toggles_survive_a_reload", () => {
    const storage = memoryStorage();
    const providers = [instant("a", async () => usage(1)).provider, instant("b", async () => usage(1)).provider];
    createStore(providers, HOST, storage).setEnabled("a", false);
    const reloaded = createStore(providers, HOST, storage);
    expect(state(reloaded, "a")).toBeNull();
    expect(state(reloaded, "b")).not.toBeNull();
  });

  it("test_start_refreshes_now_and_on_the_saved_interval_until_stopped", async () => {
    const a = instant("a", async () => usage(1));
    const store = createStore([a.provider], HOST, memoryStorage({ "wpfleger96.subscription-usage.refreshMinutes": "2" }));
    const stop = store.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(a.fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(a.fetch).toHaveBeenCalledTimes(2);
    stop();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(a.fetch).toHaveBeenCalledTimes(2);
  });

  it("test_changing_interval_persists_and_reschedules_once", async () => {
    const storage = memoryStorage();
    const a = instant("a", async () => usage(1));
    const store = createStore([a.provider], HOST, storage);
    store.start();
    await vi.advanceTimersByTimeAsync(0);
    store.setRefreshMinutes(1);
    expect(store.getSnapshot().refreshMinutes).toBe(1);
    expect(createStore([a.provider], HOST, storage).getSnapshot().refreshMinutes).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(a.fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    expect(a.fetch).toHaveBeenCalledTimes(6);
  });
});
