import { describe, expect, it } from "vitest";
import { readRefreshMinutes, writeRefreshMinutes } from "../src/settings";
import { memoryStorage } from "./memory-storage";

describe("refresh interval setting", () => {
  it("test_nothing_saved_defaults_to_five_minutes", () => {
    expect(readRefreshMinutes(memoryStorage())).toBe(5);
  });

  it("test_saved_choice_is_read_back", () => {
    const storage = memoryStorage();
    writeRefreshMinutes(storage, 15);
    expect(readRefreshMinutes(storage)).toBe(15);
  });

  it("test_unsupported_saved_value_falls_back_to_default", () => {
    expect(readRefreshMinutes(memoryStorage({ "wpfleger96.subscription-usage.refreshMinutes": "0" }))).toBe(5);
    expect(readRefreshMinutes(memoryStorage({ "wpfleger96.subscription-usage.refreshMinutes": "abc" }))).toBe(5);
  });
});

describe("provider enable setting", () => {
  it("test_unset_provider_is_enabled_and_explicit_off_is_kept", async () => {
    const { readEnabled, writeEnabled } = await import("../src/settings");
    const storage = memoryStorage();
    expect(readEnabled(storage, "claude")).toBe(true);
    writeEnabled(storage, "claude", false);
    expect(readEnabled(storage, "claude")).toBe(false);
    expect(readEnabled(storage, "codex")).toBe(true);
  });
});
