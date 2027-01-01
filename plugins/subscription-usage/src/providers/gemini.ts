import { getJson, type Host } from "../http";
import type { Provider } from "../provider";
import { DEFAULT_THRESHOLDS, requireWindows, SignInError, type Usage, type UsageWindow } from "../usage";

export const GEMINI_MODELS_URL = "https://cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels";
const RUN_CLI = "run agy to sign in again";
export const GEMINI_SIGN_IN_EXPIRED = `Antigravity sign-in expired; ${RUN_CLI}`;
const KEYRING_PREFIX = "go-keyring-base64:";

/** The Google access token Antigravity keeps in its `gemini` keychain item. */
export function geminiAccessToken(keychainItem: string | null, now: number): string {
  let token: { access_token?: unknown; expiry?: unknown } | undefined;
  try {
    const json = keychainItem?.startsWith(KEYRING_PREFIX) ? atob(keychainItem.slice(KEYRING_PREFIX.length)) : keychainItem;
    token = json == null ? undefined : JSON.parse(json)?.token;
  } catch {
    token = undefined;
  }
  if (typeof token?.access_token !== "string") {
    throw new SignInError(`No Antigravity sign-in found; ${RUN_CLI}`);
  }
  if (typeof token.expiry === "string" && Date.parse(token.expiry) <= now) {
    throw new SignInError(GEMINI_SIGN_IN_EXPIRED);
  }
  return token.access_token;
}

/** Quota pools by model provider: every Gemini model shares one, Claude models another. */
const POOLS: Readonly<Record<string, string>> = { MODEL_PROVIDER_GOOGLE: "Gemini", MODEL_PROVIDER_ANTHROPIC: "Claude" };

type Model = { modelProvider?: unknown; quotaInfo?: { remainingFraction?: unknown; resetTime?: unknown } };

/** Proto3 JSON leaves out a zero `remainingFraction`, so a metered model without one is exhausted. */
function meteredWindow(label: string, { quotaInfo }: Model): UsageWindow | undefined {
  const resetsAt = typeof quotaInfo?.resetTime === "string" ? Date.parse(quotaInfo.resetTime) : NaN;
  const remaining = quotaInfo?.remainingFraction === undefined ? 0 : quotaInfo.remainingFraction;
  if (Number.isNaN(resetsAt) || typeof remaining !== "number" || !(remaining >= 0 && remaining <= 1)) return undefined;
  return { label, usedPercent: Math.round((1 - remaining) * 1000) / 10, resetsAt };
}

/** One window per pool, from its most-used model; models with no reset time (tab completion) aren't metered. */
export function parseGeminiUsage(body: unknown): Usage {
  const models = Object.values((body as { models?: Record<string, Model> } | null)?.models ?? {});
  const windows = Object.entries(POOLS).flatMap(([provider, label]) =>
    models
      .filter((m) => m?.modelProvider === provider)
      .map((m) => meteredWindow(label, m))
      .filter((w): w is UsageWindow => w !== undefined)
      .sort((a, b) => b.usedPercent - a.usedPercent)
      .slice(0, 1),
  );
  requireWindows("Gemini", windows, ["Gemini"]);
  return { windows, thresholds: DEFAULT_THRESHOLDS };
}

export const gemini: Provider = {
  id: "gemini",
  name: "Gemini",
  async fetch(host: Host, now: number, signal: AbortSignal) {
    const token = geminiAccessToken(await host.runCommand("gemini-credentials").catch(() => null), now);
    signal.throwIfAborted();
    // The endpoint refuses clients that don't identify as Antigravity.
    const headers = { Authorization: `Bearer ${token}`, "User-Agent": "antigravity" };
    return parseGeminiUsage(await getJson(host, GEMINI_MODELS_URL, headers, GEMINI_SIGN_IN_EXPIRED, {}));
  },
};
