import type { Host } from "./http";
import type { Usage } from "./usage";

/** One subscription whose usage the plugin shows. Add one by writing a file in
 * `providers/`, listing it in `PROVIDERS`, and declaring its `manifest.host` access. */
export type Provider = Readonly<{
  id: string;
  name: string;
  /** Reads the CLI's existing sign-in and fetches usage. Checks `signal` after
   * reading credentials, so a provider turned off mid-read sends no request. */
  fetch(host: Host, now: number, signal: AbortSignal): Promise<Usage>;
}>;
