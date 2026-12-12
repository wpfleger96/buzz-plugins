import { describe, expect, it } from "vitest";
import { claudeAccessToken, parseClaudeUsage } from "../src/providers/claude";
import { SignInError } from "../src/usage";

const RESPONSE = {
  five_hour: { utilization: 12.0 },
  limits: [
    { kind: "session", percent: 12, percent_precise: 11.9, resets_at: "2026-12-12T20:59:59.648713+00:00" },
    { kind: "weekly_all", percent: 2, percent_precise: 1.5, resets_at: "2026-12-18T07:59:59.648734+00:00" },
    { kind: "weekly_scoped", percent: 0, percent_precise: 0.0, resets_at: "2026-12-18T08:00:00+00:00", scope: { model: { id: null, display_name: "Fable" } } },
    { kind: "something_new", percent: 50 },
  ],
  meter: { show_from: 70.0, warning: 75.0, critical: 90.0 },
};

describe("parseClaudeUsage", () => {
  it("test_live_response_shape_returns_session_weekly_and_model_windows", () => {
    expect(parseClaudeUsage(RESPONSE)).toEqual({
      windows: [
        { label: "5-hour", usedPercent: 11.9, resetsAt: Date.parse("2026-12-12T20:59:59.648Z") },
        { label: "Weekly", usedPercent: 1.5, resetsAt: Date.parse("2026-12-18T07:59:59.648Z") },
        { label: "Weekly (Fable)", usedPercent: 0, resetsAt: Date.parse("2026-12-18T08:00:00Z") },
      ],
      thresholds: { warning: 75, critical: 90 },
    });
  });

  it("test_missing_precise_percent_falls_back_to_whole_percent", () => {
    const usage = parseClaudeUsage({ limits: [{ kind: "session", percent: 40, resets_at: null }, { kind: "weekly_all", percent: 3 }] });
    expect(usage.windows[0]).toEqual({ label: "5-hour", usedPercent: 40, resetsAt: null });
  });

  it("test_missing_meter_uses_default_thresholds", () => {
    expect(parseClaudeUsage({ limits: RESPONSE.limits }).thresholds).toEqual({ warning: 75, critical: 90 });
  });

  it("test_model_limit_is_optional", () => {
    const usage = parseClaudeUsage({ limits: RESPONSE.limits.slice(0, 2) });
    expect(usage.windows.map((w) => w.label)).toEqual(["5-hour", "Weekly"]);
  });

  it("test_missing_or_invalid_required_window_throws_format_error", () => {
    const weeklyNull = { limits: [RESPONSE.limits[0], { kind: "weekly_all", percent: null }] };
    expect(() => parseClaudeUsage(weeklyNull)).toThrow("Claude usage response format changed: no Weekly limit");
    expect(() => parseClaudeUsage({ five_hour: { utilization: 3 } })).toThrow(/format changed: no 5-hour or Weekly/);
    expect(() => parseClaudeUsage(null)).toThrow(/format changed/);
  });
});

describe("claudeAccessToken", () => {
  const item = (oauth: object) => JSON.stringify({ claudeAiOauth: oauth });

  it("test_valid_item_returns_access_token", () => {
    expect(claudeAccessToken(item({ accessToken: "tok", expiresAt: 2000 }), 1000)).toBe("tok");
  });

  it("test_expired_token_throws_sign_in_error", () => {
    expect(() => claudeAccessToken(item({ accessToken: "tok", expiresAt: 1000 }), 1000)).toThrow(SignInError);
  });

  it("test_missing_or_malformed_item_throws_sign_in_error", () => {
    expect(() => claudeAccessToken(null, 0)).toThrow(SignInError);
    expect(() => claudeAccessToken("not json", 0)).toThrow(SignInError);
    expect(() => claudeAccessToken(item({}), 0)).toThrow(SignInError);
  });
});
