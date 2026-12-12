import { DEFAULT_THRESHOLDS, isPercent, SignInError, type Usage, type UsageWindow } from "./usage";

export const CODEX_USAGE_URL = "https://chatgpt.com/backend-api/wham/usage";
export const CODEX_AUTH_PATH = "~/.codex/auth.json";
const RUN_CLI = "run codex to sign in again";
export const CODEX_SIGN_IN_EXPIRED = `Codex sign-in expired; ${RUN_CLI}`;

const WINDOW_LABELS: Readonly<Record<number, string>> = { 18000: "5-hour", 604800: "Weekly" };

export type CodexAuth = Readonly<{ accessToken: string; accountId: string }>;

/** The ChatGPT tokens the Codex CLI keeps in `~/.codex/auth.json`. */
export function codexAuth(authJson: string | null): CodexAuth {
  let tokens: { access_token?: unknown; account_id?: unknown } | undefined;
  try {
    tokens = authJson === null ? undefined : JSON.parse(authJson)?.tokens;
  } catch {
    tokens = undefined;
  }
  if (typeof tokens?.access_token !== "string" || typeof tokens.account_id !== "string") {
    throw new SignInError(`No Codex ChatGPT sign-in found in ${CODEX_AUTH_PATH}; ${RUN_CLI}`);
  }
  return { accessToken: tokens.access_token, accountId: tokens.account_id };
}

type Window = { used_percent?: unknown; limit_window_seconds?: unknown; reset_at?: unknown };

/** Picks each window by its length, since primary and secondary aren't fixed. */
export function parseCodexUsage(body: unknown): Usage {
  const rateLimit = (body as { rate_limit?: Record<string, Window | null> } | null)?.rate_limit;
  const windows: UsageWindow[] = [rateLimit?.primary_window, rateLimit?.secondary_window]
    .filter((w): w is Window => typeof w?.limit_window_seconds === "number" && w.limit_window_seconds in WINDOW_LABELS)
    .sort((a, b) => (a.limit_window_seconds as number) - (b.limit_window_seconds as number))
    .filter((w) => isPercent(w.used_percent))
    .map((w) => ({
      label: WINDOW_LABELS[w.limit_window_seconds as number],
      usedPercent: w.used_percent as number,
      resetsAt: typeof w.reset_at === "number" ? w.reset_at * 1000 : null,
    }));
  if (windows.length === 0) throw new Error("Codex usage response had no 5-hour or weekly window");
  return { windows, thresholds: DEFAULT_THRESHOLDS };
}
