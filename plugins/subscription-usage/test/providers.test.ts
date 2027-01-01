import { describe, expect, it, vi } from "vitest";
import type { Host } from "../src/http";
import { claude } from "../src/providers/claude";
import { codex } from "../src/providers/codex";
import { gemini } from "../src/providers/gemini";
import { SignInError } from "../src/usage";

const keychain = JSON.stringify({ claudeAiOauth: { accessToken: "claude-tok", expiresAt: 2000 } });
const authJson = JSON.stringify({ tokens: { access_token: "codex-tok", account_id: "acct" } });
const CLAUDE_BODY = { limits: [{ kind: "session", percent: 5 }, { kind: "weekly_all", percent: 1 }] };
const CODEX_BODY = {
  rate_limit: {
    primary_window: { used_percent: 1, limit_window_seconds: 18000 },
    secondary_window: { used_percent: 2, limit_window_seconds: 604800 },
  },
};
const geminiItem = `go-keyring-base64:${btoa(JSON.stringify({ token: { access_token: "gemini-tok" } }))}\n`;
const live = () => new AbortController().signal;

function host(status: number, body: object) {
  return {
    runCommand: vi.fn(async (): Promise<string | null> => keychain),
    readFile: vi.fn(async () => new TextEncoder().encode(authJson)),
    request: vi.fn(async (_input: { url: string; method?: string; headers: Record<string, string>; body?: string }) => ({ status, body: JSON.stringify(body) })),
  } satisfies Host;
}

describe("providers", () => {
  it("test_claude_sends_keychain_token_with_oauth_beta_header", async () => {
    const h = host(200, CLAUDE_BODY);
    await claude.fetch(h, 1000, live());
    expect(h.request).toHaveBeenCalledWith({
      url: "https://api.anthropic.com/api/oauth/usage",
      headers: { Authorization: "Bearer claude-tok", "anthropic-beta": "oauth-2025-04-20" },
    });
  });

  it("test_claude_falls_back_to_credentials_file_without_keychain", async () => {
    const h = host(200, CLAUDE_BODY);
    h.runCommand.mockImplementation(async () => Promise.reject(new Error("security: not found")));
    h.readFile.mockImplementation(async () => new TextEncoder().encode(keychain));
    await claude.fetch(h, 1000, live());
    expect(h.readFile).toHaveBeenCalledWith("~/.claude/.credentials.json");
    expect(h.request.mock.calls[0][0].headers).toMatchObject({ Authorization: "Bearer claude-tok" });
  });

  it("test_claude_without_keychain_or_credentials_file_is_a_sign_in_error", async () => {
    const h = host(200, CLAUDE_BODY);
    h.runCommand.mockImplementation(async () => null);
    h.readFile.mockImplementation(async () => Promise.reject(new Error("No such file")));
    await expect(claude.fetch(h, 1000, live())).rejects.toBeInstanceOf(SignInError);
    expect(h.request).not.toHaveBeenCalled();
  });

  it("test_codex_sends_auth_file_token_and_account", async () => {
    const h = host(200, CODEX_BODY);
    await codex.fetch(h, 1000, live());
    expect(h.request.mock.calls[0][0].headers).toMatchObject({ Authorization: "Bearer codex-tok", "ChatGPT-Account-Id": "acct" });
  });

  it("test_gemini_posts_keychain_token_as_antigravity", async () => {
    const h = host(200, { models: { g: { modelProvider: "MODEL_PROVIDER_GOOGLE", quotaInfo: { remainingFraction: 1, resetTime: "2027-01-02T03:49:18Z" } } } });
    h.runCommand.mockImplementation(async () => geminiItem);
    await gemini.fetch(h, 1000, live());
    expect(h.runCommand).toHaveBeenCalledWith("gemini-credentials");
    expect(h.request).toHaveBeenCalledWith({
      url: "https://cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels",
      method: "POST",
      headers: { Authorization: "Bearer gemini-tok", "User-Agent": "antigravity", "Content-Type": "application/json" },
      body: "{}",
    });
  });

  it("test_unauthorized_response_is_a_sign_in_error", async () => {
    await expect(claude.fetch(host(401, {}), 1000, live())).rejects.toBeInstanceOf(SignInError);
    await expect(codex.fetch(host(401, {}), 1000, live())).rejects.toBeInstanceOf(SignInError);
    const h = host(401, {});
    h.runCommand.mockImplementation(async () => geminiItem);
    await expect(gemini.fetch(h, 1000, live())).rejects.toBeInstanceOf(SignInError);
  });

  it("test_other_http_failure_is_a_plain_error", async () => {
    const error = await claude.fetch(host(500, {}), 1000, live()).catch((e) => e);
    expect(error).not.toBeInstanceOf(SignInError);
    expect(error.message).toMatch(/HTTP 500/);
  });

  it("test_missing_codex_auth_file_is_a_sign_in_error", async () => {
    const h = { ...host(200, {}), readFile: async () => Promise.reject(new Error("No such file")) };
    await expect(codex.fetch(h, 1000, live())).rejects.toBeInstanceOf(SignInError);
    expect(h.request).not.toHaveBeenCalled();
  });

  it("test_abort_during_credential_read_sends_no_request", async () => {
    for (const [provider, item] of [[claude, keychain], [codex, keychain], [gemini, geminiItem]] as const) {
      const controller = new AbortController();
      const h = host(200, {});
      h.runCommand.mockImplementation(async () => (controller.abort(), item));
      h.readFile.mockImplementation(async () => (controller.abort(), new TextEncoder().encode(authJson)));
      await expect(provider.fetch(h, 1000, controller.signal)).rejects.toThrow();
      expect(h.request).not.toHaveBeenCalled();
    }
  });
});
