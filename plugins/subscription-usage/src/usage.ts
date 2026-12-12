export type UsageWindow = Readonly<{
  label: string;
  usedPercent: number;
  /** Epoch milliseconds, or null when the provider gave none. */
  resetsAt: number | null;
}>;

export type Thresholds = Readonly<{ warning: number; critical: number }>;

export type Usage = Readonly<{
  windows: readonly UsageWindow[];
  thresholds: Thresholds;
}>;

/** Anthropic's own meter thresholds, also used for Codex. */
export const DEFAULT_THRESHOLDS: Thresholds = { warning: 75, critical: 90 };

/** The stored sign-in is missing or expired; the CLI must refresh it. */
export class SignInError extends Error {}

export function isPercent(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** Throws unless every label in `required` is among `windows`. */
export function requireWindows(provider: string, windows: readonly UsageWindow[], required: readonly string[]) {
  const missing = required.filter((label) => !windows.some((w) => w.label === label));
  if (missing.length) {
    throw new Error(`${provider} usage response format changed: no ${missing.join(" or ")} limit`);
  }
}
