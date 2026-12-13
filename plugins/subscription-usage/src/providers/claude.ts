import { getJson, type Host } from "../http";
import type { Provider } from "../provider";
import { DEFAULT_THRESHOLDS, isPercent, requireWindows, SignInError, type Usage, type UsageWindow } from "../usage";

export const CLAUDE_USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const RUN_CLI = "run claude to sign in again";
export const CLAUDE_SIGN_IN_EXPIRED = `Claude Code sign-in expired; ${RUN_CLI}`;
/** Where Claude Code keeps its sign-in on Linux, which has no keychain item. */
export const CLAUDE_CREDENTIALS_PATH = "~/.claude/.credentials.json";

/** The access token from Claude Code's stored sign-in (keychain item or credentials file). */
export function claudeAccessToken(keychainItem: string | null, now: number): string {
  let oauth: { accessToken?: unknown; expiresAt?: unknown } | undefined;
  try {
    oauth = keychainItem === null ? undefined : JSON.parse(keychainItem)?.claudeAiOauth;
  } catch {
    oauth = undefined;
  }
  if (typeof oauth?.accessToken !== "string") {
    throw new SignInError(`No Claude Code sign-in found; ${RUN_CLI}`);
  }
  if (typeof oauth.expiresAt === "number" && oauth.expiresAt <= now) {
    throw new SignInError(CLAUDE_SIGN_IN_EXPIRED);
  }
  return oauth.accessToken;
}

type Limit = {
  kind?: unknown;
  percent?: unknown;
  percent_precise?: unknown;
  resets_at?: unknown;
  scope?: { model?: { display_name?: unknown } } | null;
};

function label(limit: Limit): string | undefined {
  if (limit.kind === "session") return "5-hour";
  if (limit.kind === "weekly_all") return "Weekly";
  const model = limit.scope?.model?.display_name;
  if (limit.kind === "weekly_scoped" && typeof model === "string") return `Weekly (${model})`;
  return undefined;
}

export function parseClaudeUsage(body: unknown): Usage {
  const { limits, meter } = (body ?? {}) as { limits?: unknown; meter?: { warning?: unknown; critical?: unknown } };
  const windows: UsageWindow[] = [];
  for (const limit of Array.isArray(limits) ? (limits as Limit[]) : []) {
    const name = label(limit);
    const used = isPercent(limit.percent_precise) ? limit.percent_precise : limit.percent;
    if (!name || !isPercent(used)) continue;
    const resetsAt = typeof limit.resets_at === "string" ? Date.parse(limit.resets_at) : NaN;
    windows.push({ label: name, usedPercent: used, resetsAt: Number.isNaN(resetsAt) ? null : resetsAt });
  }
  requireWindows("Claude", windows, ["5-hour", "Weekly"]);
  return {
    windows,
    thresholds:
      isPercent(meter?.warning) && isPercent(meter?.critical)
        ? { warning: meter.warning, critical: meter.critical }
        : DEFAULT_THRESHOLDS,
  };
}

/** The macOS keychain item, else the Linux credentials file. */
async function claudeCredentials(host: Host): Promise<string | null> {
  const keychainItem = await host.runCommand("claude-credentials").catch(() => null);
  if (keychainItem !== null) return keychainItem;
  const file = await host.readFile?.(CLAUDE_CREDENTIALS_PATH).catch(() => undefined);
  return file ? new TextDecoder().decode(file) : null;
}

export const claude: Provider = {
  id: "claude",
  name: "Claude Code",
  async fetch(host: Host, now: number, signal: AbortSignal) {
    const token = claudeAccessToken(await claudeCredentials(host), now);
    signal.throwIfAborted();
    const headers = { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20" };
    return parseClaudeUsage(await getJson(host, CLAUDE_USAGE_URL, headers, CLAUDE_SIGN_IN_EXPIRED));
  },
};
