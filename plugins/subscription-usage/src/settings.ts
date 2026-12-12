export const REFRESH_MINUTE_OPTIONS = [1, 2, 5, 10, 15, 30, 60] as const;
export const DEFAULT_REFRESH_MINUTES = 5;
const PREFIX = "wpfleger96.subscription-usage";

export type SettingsStorage = Pick<Storage, "getItem" | "setItem">;

export function readRefreshMinutes(storage: SettingsStorage): number {
  const saved = Number(storage.getItem(`${PREFIX}.refreshMinutes`));
  return (REFRESH_MINUTE_OPTIONS as readonly number[]).includes(saved) ? saved : DEFAULT_REFRESH_MINUTES;
}

export function writeRefreshMinutes(storage: SettingsStorage, minutes: number): void {
  storage.setItem(`${PREFIX}.refreshMinutes`, String(minutes));
}

/** Providers are on unless explicitly turned off. */
export function readEnabled(storage: SettingsStorage, providerId: string): boolean {
  return storage.getItem(`${PREFIX}.enabled.${providerId}`) !== "false";
}

export function writeEnabled(storage: SettingsStorage, providerId: string, enabled: boolean): void {
  storage.setItem(`${PREFIX}.enabled.${providerId}`, String(enabled));
}
