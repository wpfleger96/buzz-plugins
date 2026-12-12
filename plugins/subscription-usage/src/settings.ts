export const REFRESH_MINUTE_OPTIONS = [1, 2, 5, 10, 15, 30, 60] as const;
export const DEFAULT_REFRESH_MINUTES = 5;
const KEY = "wpfleger96.subscription-usage.refreshMinutes";

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

export function readRefreshMinutes(storage: Storage): number {
  const saved = Number(storage.getItem(KEY));
  return (REFRESH_MINUTE_OPTIONS as readonly number[]).includes(saved) ? saved : DEFAULT_REFRESH_MINUTES;
}

export function writeRefreshMinutes(storage: Storage, minutes: number): void {
  storage.setItem(KEY, String(minutes));
}
