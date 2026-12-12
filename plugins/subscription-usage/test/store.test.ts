import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStore, highestPercentUsed, usageReport } from "../src/store";
import { SignInError, type Usage } from "../src/usage";
import { memoryStorage } from "./memory-storage";

const usage = (percent: number): Usage => ({
  windows: [{ label: "5-hour", usedPercent: percent, resetsAt: Date.UTC(2026, 11, 12, 21) }],
  thresholds: { warning: 75, critical: 90 },
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createStore", () => {
  it("test_successful_refresh_records_usage_and_time", async () => {
    const store = createStore({ claude: async () => usage(12), codex: async () => usage(30) }, memoryStorage(), () => 1000);
    await store.refresh();
    const { claude, codex } = store.getSnapshot().providers;
    expect(claude).toEqual({ usage: usage(12), lastSuccessAt: 1000, error: null, needsSignIn: false });
    expect(codex.usage).toEqual(usage(30));
    expect(highestPercentUsed(store.getSnapshot())).toBe(30);
  });

  it("test_failure_after_success_keeps_last_numbers_as_stale", async () => {
    let fail = false;
    const store = createStore(
      { claude: async () => (fail ? Promise.reject(new SignInError("expired")) : usage(12)), codex: async () => usage(1) },
      memoryStorage(),
      () => 1000,
    );
    await store.refresh();
    fail = true;
    await store.refresh();
    expect(store.getSnapshot().providers.claude).toEqual({ usage: usage(12), lastSuccessAt: 1000, error: "expired", needsSignIn: true });
    expect(usageReport(store.getSnapshot()).claude).toMatchObject({ status: "stale", needsSignIn: true, error: "expired" });
  });

  it("test_failure_without_prior_success_reports_error_not_zero", async () => {
    const store = createStore(
      { claude: async () => Promise.reject(new Error("HTTP 500")), codex: async () => Promise.reject(new Error("boom")) },
      memoryStorage(),
    );
    await store.refresh();
    expect(highestPercentUsed(store.getSnapshot())).toBeNull();
    expect(usageReport(store.getSnapshot()).claude).toMatchObject({ status: "error", needsSignIn: false, windows: [], lastSuccessAt: null });
  });

  it("test_report_before_first_fetch_is_loading", () => {
    const store = createStore({ claude: async () => usage(1), codex: async () => usage(1) }, memoryStorage());
    expect(usageReport(store.getSnapshot()).codex).toMatchObject({ status: "loading", windows: [] });
  });

  it("test_concurrent_refreshes_share_one_fetch", async () => {
    const claude = vi.fn(async () => usage(1));
    const store = createStore({ claude, codex: async () => usage(1) }, memoryStorage());
    await Promise.all([store.refresh(), store.refresh()]);
    expect(claude).toHaveBeenCalledTimes(1);
  });

  it("test_start_refreshes_now_and_on_the_saved_interval", async () => {
    const claude = vi.fn(async () => usage(1));
    const store = createStore({ claude, codex: async () => usage(1) }, memoryStorage({ "wpfleger96.subscription-usage.refreshMinutes": "2" }));
    const stop = store.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(claude).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(claude).toHaveBeenCalledTimes(2);
    stop();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(claude).toHaveBeenCalledTimes(2);
  });

  it("test_changing_interval_persists_and_reschedules", async () => {
    const storage = memoryStorage();
    const claude = vi.fn(async () => usage(1));
    const store = createStore({ claude, codex: async () => usage(1) }, storage);
    store.start();
    await vi.advanceTimersByTimeAsync(0);
    store.setRefreshMinutes(1);
    expect(store.getSnapshot().refreshMinutes).toBe(1);
    expect(createStore({ claude, codex: claude }, storage).getSnapshot().refreshMinutes).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(claude).toHaveBeenCalledTimes(2);
  });
});
