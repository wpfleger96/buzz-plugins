import type { Host } from "../http";
import type { Provider } from "../provider";
import { DEFAULT_THRESHOLDS, requireWindows, SignInError, type Usage, type UsageWindow } from "../usage";

export const GEMINI_UNAVAILABLE = "Couldn't run agy usage; check that the Antigravity CLI is installed and signed in";

const WINDOW_LABELS: Readonly<Record<string, string>> = { "5h": "5-hour", weekly: "Weekly" };
/** Each group shares one 5-hour and one weekly limit; groups after Gemini get their name appended. */
const GROUP_SUFFIXES: Readonly<Record<string, string>> = { "Gemini Models": "", "Claude and GPT models": " (Claude/GPT)" };

type Bucket = { window?: unknown; remaining_fraction?: unknown; reset_time?: unknown };
type Group = { name?: unknown; buckets?: unknown };

function usageWindow(suffix: string, bucket: Bucket): UsageWindow | undefined {
  const label = typeof bucket?.window === "string" ? WINDOW_LABELS[bucket.window] : undefined;
  // JSON output leaves out a zero `remaining_fraction`.
  const remaining = bucket.remaining_fraction === undefined ? 0 : bucket.remaining_fraction;
  if (!label || typeof remaining !== "number" || !(remaining >= 0 && remaining <= 1)) return undefined;
  const resetsAt = typeof bucket.reset_time === "string" ? Date.parse(bucket.reset_time) : NaN;
  return { label: label + suffix, usedPercent: Math.round((1 - remaining) * 1000) / 10, resetsAt: Number.isNaN(resetsAt) ? null : resetsAt };
}

/** Parses `agy usage --json`: `command.data.groups[].buckets[]`, one per window. */
export function parseGeminiUsage(output: string | null): Usage {
  let body: { status?: unknown; command?: { data?: { groups?: unknown } } } | undefined;
  try {
    body = output === null ? undefined : JSON.parse(output);
  } catch {
    body = undefined;
  }
  if (body?.status !== "SUCCESS") throw new SignInError(GEMINI_UNAVAILABLE);
  const groups = body.command?.data?.groups;
  const windows = (Array.isArray(groups) ? (groups as Group[]) : []).flatMap((group) => {
    const suffix = typeof group?.name === "string" ? GROUP_SUFFIXES[group.name] : undefined;
    if (suffix === undefined || !Array.isArray(group.buckets)) return [];
    return (group.buckets as Bucket[])
      .map((b) => usageWindow(suffix, b))
      .filter((w): w is UsageWindow => w !== undefined)
      .sort((a, b) => a.label.localeCompare(b.label));
  });
  requireWindows("Gemini", windows, ["5-hour", "Weekly"]);
  return { windows, thresholds: DEFAULT_THRESHOLDS };
}

/** `agy usage` renews Antigravity's Google token itself, so the numbers never go stale from an expired token. */
export const gemini: Provider = {
  id: "gemini",
  name: "Gemini",
  async fetch(host: Host) {
    return parseGeminiUsage(await host.runCommand("antigravity-usage").catch(() => null));
  },
};
