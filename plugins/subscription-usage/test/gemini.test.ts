import { describe, expect, it } from "vitest";
import { geminiAccessToken, parseGeminiUsage } from "../src/providers/gemini";
import { SignInError } from "../src/usage";

const GEMINI_RESET = "2027-01-02T03:49:18Z";
const CLAUDE_RESET = "2027-01-02T03:55:45Z";
const RESPONSE = {
  models: {
    "gemini-3-flash": { modelProvider: "MODEL_PROVIDER_GOOGLE", quotaInfo: { remainingFraction: 0.84392, resetTime: GEMINI_RESET } },
    "gemini-3.5-flash-lite": { modelProvider: "MODEL_PROVIDER_GOOGLE", quotaInfo: { remainingFraction: 0.9, resetTime: GEMINI_RESET } },
    tab_flash_lite_preview: { modelProvider: "MODEL_PROVIDER_GOOGLE", quotaInfo: { remainingFraction: 0 } },
    "claude-opus-5-5-low": { modelProvider: "MODEL_PROVIDER_ANTHROPIC", quotaInfo: { remainingFraction: 1, resetTime: CLAUDE_RESET } },
  },
  defaultAgentModelId: "claude-opus-5-5-low",
};

describe("parseGeminiUsage", () => {
  it("test_live_response_shape_returns_one_window_per_pool", () => {
    const usage = parseGeminiUsage(RESPONSE);
    expect(usage.windows).toEqual([
      { label: "Gemini", usedPercent: expect.closeTo(15.608, 3), resetsAt: Date.parse(GEMINI_RESET) },
      { label: "Claude", usedPercent: 0, resetsAt: Date.parse(CLAUDE_RESET) },
    ]);
    expect(usage.thresholds).toEqual({ warning: 75, critical: 90 });
  });

  it("test_account_without_claude_models_returns_gemini_only", () => {
    const { "claude-opus-5-5-low": _, ...models } = RESPONSE.models;
    expect(parseGeminiUsage({ models }).windows.map((w) => w.label)).toEqual(["Gemini"]);
  });

  it("test_missing_or_invalid_gemini_quota_throws_format_error", () => {
    expect(() => parseGeminiUsage({})).toThrow("Gemini usage response format changed: no Gemini limit");
    const bad = { models: { g: { modelProvider: "MODEL_PROVIDER_GOOGLE", quotaInfo: { remainingFraction: "0.8", resetTime: GEMINI_RESET } } } };
    expect(() => parseGeminiUsage(bad)).toThrow(/format changed/);
  });
});

const item = (token: object) => `go-keyring-base64:${btoa(JSON.stringify({ token, auth_method: "consumer" }))}`;

describe("geminiAccessToken", () => {
  it("test_keyring_item_returns_access_token_before_expiry", () => {
    expect(geminiAccessToken(item({ access_token: "tok", expiry: "2027-01-01T18:48:38.603633-05:00" }), Date.parse("2027-01-01T23:00:00Z"))).toBe("tok");
  });

  it("test_expired_token_throws_sign_in_expired", () => {
    const expired = item({ access_token: "tok", expiry: "2027-01-01T18:48:38-05:00" });
    expect(() => geminiAccessToken(expired, Date.parse("2027-01-02T00:00:00Z"))).toThrow("Antigravity sign-in expired");
  });

  it("test_missing_or_garbled_item_throws_sign_in_error", () => {
    expect(() => geminiAccessToken(null, 0)).toThrow(SignInError);
    expect(() => geminiAccessToken("go-keyring-base64:%%%", 0)).toThrow(SignInError);
  });
});
