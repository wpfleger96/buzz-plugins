import { CLAUDE_SIGN_IN_EXPIRED, CLAUDE_USAGE_URL, claudeAccessToken, parseClaudeUsage } from "./claude";
import { CODEX_AUTH_PATH, CODEX_SIGN_IN_EXPIRED, CODEX_USAGE_URL, codexAuth, parseCodexUsage } from "./codex";
import { SignInError, type Usage } from "./usage";

/** The part of Buzz's `ctx.host` this plugin uses. */
export type Host = Readonly<{
  runCommand(id: string): Promise<string | null>;
  readFile?: (path: string) => Promise<Uint8Array>;
  request(input: {
    url: string;
    headers: Record<string, string>;
  }): Promise<{ status: number; body: string }>;
}>;

async function getJson(host: Host, url: string, headers: Record<string, string>, signInExpired: string) {
  const response = await host.request({ url, headers });
  if (response.status === 401 || response.status === 403) throw new SignInError(signInExpired);
  if (response.status !== 200) throw new Error(`Usage request failed with HTTP ${response.status}`);
  return JSON.parse(response.body) as unknown;
}

export async function fetchClaude(host: Host, now: number): Promise<Usage> {
  const token = claudeAccessToken(await host.runCommand("claude-credentials"), now);
  const body = await getJson(
    host,
    CLAUDE_USAGE_URL,
    { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20" },
    CLAUDE_SIGN_IN_EXPIRED,
  );
  return parseClaudeUsage(body);
}

export async function fetchCodex(host: Host): Promise<Usage> {
  const file = await host.readFile?.(CODEX_AUTH_PATH).catch(() => undefined);
  const auth = codexAuth(file ? new TextDecoder().decode(file) : null);
  const body = await getJson(
    host,
    CODEX_USAGE_URL,
    { Authorization: `Bearer ${auth.accessToken}`, "ChatGPT-Account-Id": auth.accountId, "User-Agent": "codex-cli" },
    CODEX_SIGN_IN_EXPIRED,
  );
  return parseCodexUsage(body);
}
