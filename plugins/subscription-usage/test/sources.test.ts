import { describe, expect, it, vi } from "vitest";
import { fetchClaude, fetchCodex, type Host } from "../src/sources";
import { SignInError } from "../src/usage";

const keychain = JSON.stringify({ claudeAiOauth: { accessToken: "claude-tok", expiresAt: 2000 } });
const authJson = JSON.stringify({ tokens: { access_token: "codex-tok", account_id: "acct" } });

function host(status: number, body: object): Host & { request: ReturnType<typeof vi.fn> } {
  return {
    runCommand: async () => keychain,
    readFile: async () => new TextEncoder().encode(authJson),
    request: vi.fn(async () => ({ status, body: JSON.stringify(body) })),
  };
}

describe("fetchers", () => {
  it("test_claude_sends_keychain_token_with_oauth_beta_header", async () => {
    const h = host(200, { limits: [{ kind: "session", percent: 5 }] });
    await fetchClaude(h, 1000);
    expect(h.request).toHaveBeenCalledWith({
      url: "https://api.anthropic.com/api/oauth/usage",
      headers: { Authorization: "Bearer claude-tok", "anthropic-beta": "oauth-2025-04-20" },
    });
  });

  it("test_codex_sends_auth_file_token_and_account", async () => {
    const h = host(200, { rate_limit: { primary_window: { used_percent: 1, limit_window_seconds: 18000 } } });
    await fetchCodex(h);
    expect(h.request.mock.calls[0][0].headers).toMatchObject({ Authorization: "Bearer codex-tok", "ChatGPT-Account-Id": "acct" });
  });

  it("test_unauthorized_response_is_a_sign_in_error", async () => {
    await expect(fetchClaude(host(401, {}), 1000)).rejects.toBeInstanceOf(SignInError);
    await expect(fetchCodex(host(401, {}))).rejects.toBeInstanceOf(SignInError);
  });

  it("test_other_http_failure_is_a_plain_error", async () => {
    const error = await fetchClaude(host(500, {}), 1000).catch((e) => e);
    expect(error).not.toBeInstanceOf(SignInError);
    expect(error.message).toMatch(/HTTP 500/);
  });

  it("test_missing_codex_auth_file_is_a_sign_in_error", async () => {
    const h = { ...host(200, {}), readFile: async () => Promise.reject(new Error("No such file")) };
    await expect(fetchCodex(h)).rejects.toBeInstanceOf(SignInError);
    expect(h.request).not.toHaveBeenCalled();
  });
});
