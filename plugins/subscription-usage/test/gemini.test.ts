import { describe, expect, it } from "vitest";
import { GEMINI_UNAVAILABLE, parseGeminiUsage } from "../src/providers/gemini";
import { SignInError } from "../src/usage";

const FIVE_HOUR_RESET = "2027-01-02T03:49:18Z";
const WEEKLY_RESET = "2027-01-05T20:41:29Z";
const output = (groups: unknown, status = "SUCCESS") => JSON.stringify({ status, command: { name: "usage", data: { groups } } });
const GROUPS = [
  {
    name: "Gemini Models",
    buckets: [
      { id: "gemini-weekly", window: "weekly", remaining_fraction: 0.94571936, reset_time: WEEKLY_RESET },
      { id: "gemini-5h", window: "5h", remaining_fraction: 0, reset_time: FIVE_HOUR_RESET },
    ],
  },
  {
    name: "Claude and GPT models",
    buckets: [
      { id: "3p-weekly", window: "weekly", remaining_fraction: 1 },
      { id: "3p-5h", window: "5h", remaining_fraction: 1 },
    ],
  },
];

describe("parseGeminiUsage", () => {
  it("test_live_output_returns_both_windows_per_group", () => {
    const usage = parseGeminiUsage(output(GROUPS));
    expect(usage.windows).toEqual([
      { label: "5-hour", usedPercent: 100, resetsAt: Date.parse(FIVE_HOUR_RESET) },
      { label: "Weekly", usedPercent: 5.4, resetsAt: Date.parse(WEEKLY_RESET) },
      { label: "5-hour (Claude/GPT)", usedPercent: 0, resetsAt: null },
      { label: "Weekly (Claude/GPT)", usedPercent: 0, resetsAt: null },
    ]);
    expect(usage.thresholds).toEqual({ warning: 75, critical: 90 });
  });

  it("test_omitted_remaining_fraction_is_fully_used", () => {
    const groups = [{ name: "Gemini Models", buckets: [{ window: "5h", reset_time: FIVE_HOUR_RESET }, { window: "weekly" }] }];
    expect(parseGeminiUsage(output(groups)).windows.map((w) => w.usedPercent)).toEqual([100, 100]);
  });

  it("test_unknown_groups_and_windows_are_skipped", () => {
    const gemini = { ...GROUPS[0], buckets: [...GROUPS[0].buckets, { window: "daily", remaining_fraction: 1 }] };
    const groups = [gemini, { name: "Something new", buckets: [{ window: "5h" }] }, null];
    expect(parseGeminiUsage(output(groups)).windows.map((w) => w.label)).toEqual(["5-hour", "Weekly"]);
  });

  it("test_missing_or_invalid_gemini_window_throws_format_error", () => {
    expect(() => parseGeminiUsage(output([]))).toThrow("Gemini usage response format changed: no 5-hour or Weekly limit");
    for (const remaining_fraction of [null, "0.8", 1.5]) {
      const groups = [{ name: "Gemini Models", buckets: [{ window: "5h", remaining_fraction }, GROUPS[0].buckets[0]] }];
      expect(() => parseGeminiUsage(output(groups))).toThrow(/format changed: no 5-hour/);
    }
  });

  it("test_failed_or_missing_command_is_a_sign_in_error", () => {
    for (const result of [null, "agy: not signed in", output(GROUPS, "ERROR")]) {
      expect(() => parseGeminiUsage(result)).toThrow(SignInError);
      expect(() => parseGeminiUsage(result)).toThrow(GEMINI_UNAVAILABLE);
    }
  });
});
