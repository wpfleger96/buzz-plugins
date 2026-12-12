import { describe, expect, it } from "vitest";
import { codexAuth, parseCodexUsage } from "../src/providers/codex";
import { SignInError } from "../src/usage";

const FIVE_HOUR = { used_percent: 14, limit_window_seconds: 18000, reset_after_seconds: 17163, reset_at: 1797110701 };
const WEEKLY = { used_percent: 2, limit_window_seconds: 604800, reset_after_seconds: 603963, reset_at: 1797697501 };

describe("parseCodexUsage", () => {
  it("test_live_response_shape_returns_both_windows", () => {
    const usage = parseCodexUsage({ plan_type: "plus", rate_limit: { allowed: true, primary_window: FIVE_HOUR, secondary_window: WEEKLY } });
    expect(usage.windows).toEqual([
      { label: "5-hour", usedPercent: 14, resetsAt: 1797110701000 },
      { label: "Weekly", usedPercent: 2, resetsAt: 1797697501000 },
    ]);
    expect(usage.thresholds).toEqual({ warning: 75, critical: 90 });
  });

  it("test_swapped_windows_are_picked_by_length", () => {
    const usage = parseCodexUsage({ rate_limit: { primary_window: WEEKLY, secondary_window: FIVE_HOUR } });
    expect(usage.windows.map((w) => w.label)).toEqual(["5-hour", "Weekly"]);
  });

  it("test_unknown_window_length_counts_as_missing", () => {
    const body = { rate_limit: { primary_window: { ...FIVE_HOUR, limit_window_seconds: 3600 }, secondary_window: WEEKLY } };
    expect(() => parseCodexUsage(body)).toThrow("Codex usage response format changed: no 5-hour limit");
  });

  it("test_missing_or_invalid_required_window_throws_format_error", () => {
    expect(() => parseCodexUsage({ rate_limit: { primary_window: FIVE_HOUR, secondary_window: null } })).toThrow(/format changed: no Weekly/);
    expect(() => parseCodexUsage({ rate_limit: { primary_window: { ...FIVE_HOUR, used_percent: "14" }, secondary_window: WEEKLY } })).toThrow(/format changed/);
  });
});

describe("codexAuth", () => {
  it("test_chatgpt_sign_in_returns_token_and_account", () => {
    const file = JSON.stringify({ auth_mode: "chatgpt", OPENAI_API_KEY: null, tokens: { access_token: "tok", account_id: "acct" } });
    expect(codexAuth(file)).toEqual({ accessToken: "tok", accountId: "acct" });
  });

  it("test_api_key_only_or_missing_file_throws_sign_in_error", () => {
    expect(() => codexAuth(JSON.stringify({ OPENAI_API_KEY: "sk", tokens: null }))).toThrow(SignInError);
    expect(() => codexAuth(null)).toThrow(SignInError);
  });
});
