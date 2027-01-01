import { SignInError } from "./usage";

/** The part of Buzz's `ctx.host` the providers use. */
export type Host = Readonly<{
  runCommand(id: string): Promise<string | null>;
  readFile?: (path: string) => Promise<Uint8Array>;
  request(input: { url: string; method?: string; headers: Record<string, string>; body?: string }): Promise<{ status: number; body: string }>;
}>;

/** Fetches a JSON usage response, POSTing `body` when given; 401 and 403 mean the CLI's sign-in expired. */
export async function getJson(host: Host, url: string, headers: Record<string, string>, signInExpired: string, body?: object) {
  const response = await host.request(
    body === undefined
      ? { url, headers }
      : { url, method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  if (response.status === 401 || response.status === 403) throw new SignInError(signInExpired);
  if (response.status !== 200) throw new Error(`Usage request failed with HTTP ${response.status}`);
  return JSON.parse(response.body) as unknown;
}
