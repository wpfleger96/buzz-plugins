// plugins/subscription-usage/src/settings.ts
var REFRESH_MINUTE_OPTIONS = [1, 2, 5, 10, 15, 30, 60];
var DEFAULT_REFRESH_MINUTES = 5;
var PREFIX = "wpfleger96.subscription-usage";
function readRefreshMinutes(storage) {
  const saved = Number(storage.getItem(`${PREFIX}.refreshMinutes`));
  return REFRESH_MINUTE_OPTIONS.includes(saved) ? saved : DEFAULT_REFRESH_MINUTES;
}
function writeRefreshMinutes(storage, minutes) {
  storage.setItem(`${PREFIX}.refreshMinutes`, String(minutes));
}
function readEnabled(storage, providerId) {
  return storage.getItem(`${PREFIX}.enabled.${providerId}`) !== "false";
}
function writeEnabled(storage, providerId, enabled) {
  storage.setItem(`${PREFIX}.enabled.${providerId}`, String(enabled));
}

// plugins/subscription-usage/src/page.ts
var time = (ms) => new Date(ms).toLocaleString(void 0, { weekday: "short", hour: "numeric", minute: "2-digit" });
function barColor(percent, { warning, critical }) {
  if (percent >= critical) return "var(--border-danger)";
  if (percent >= warning) return "var(--icon-status-progress)";
  return "var(--icon-status-complete)";
}
function usagePage(React, ui, store, useSnapshot) {
  const h = React.createElement;
  const caption = { color: "var(--text-subtle)", fontVariantNumeric: "tabular-nums" };
  const Badge = ui.Badge ?? ((p) => h("span", { style: caption }, p.children));
  const SettingsGroup = ui.SettingsGroup ?? ((p) => h("div", { className: "ui-card", style: { display: "grid" } }, p.children));
  const SwitchRow = ui.SwitchPreferenceRow ?? ((p) => h(
    "label",
    { style: { display: "flex", justifyContent: "space-between", padding: "var(--space-2) var(--space-3)" } },
    p.label,
    h("input", { type: "checkbox", checked: p.checked, onChange: () => p.onCheckedChange(!p.checked) })
  ));
  const IntervalSelect = ui.Select ?? ((p) => h(
    "label",
    { style: { display: "flex", justifyContent: "space-between", padding: "var(--space-2) var(--space-3)" } },
    p.label,
    h(
      "select",
      { value: p.value, onChange: (e) => p.onValueChange(e.target.value) },
      p.options.map((o) => h("option", { key: o.value, value: o.value }, o.label))
    )
  ));
  function Bar({ window, thresholds }) {
    const percent = Math.round(window.usedPercent);
    return h(
      "div",
      { style: { display: "grid", gap: "var(--space-1)" } },
      h(
        "div",
        { style: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "var(--space-2)" } },
        h("span", { style: { color: "var(--text-standard)" } }, window.label),
        h("span", { style: { ...caption, color: "var(--text-standard)" } }, `${percent}% used`)
      ),
      h(
        "div",
        {
          role: "meter",
          "aria-label": `${window.label} usage`,
          "aria-valuenow": percent,
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          style: { height: "var(--space-1h)", borderRadius: "var(--radius-pill)", background: "var(--affordance-subtle)", overflow: "hidden" }
        },
        h("div", {
          style: { width: `${Math.min(percent, 100)}%`, height: "100%", borderRadius: "inherit", background: barColor(percent, thresholds) }
        })
      ),
      window.resetsAt !== null && h("span", { style: caption }, `Resets ${time(window.resetsAt)}`)
    );
  }
  function ProviderSection({ name, state }) {
    const { usage, lastSuccessAt, error, needsSignIn } = state;
    const status = error && h(Badge, null, needsSignIn ? "Sign in needed" : usage ? "Stale" : "Error");
    const body = h(
      "div",
      { style: { display: "grid", gap: "var(--space-4)" } },
      error && h("p", { style: { margin: 0, color: usage ? "var(--text-warning)" : "var(--text-danger)" } }, error),
      usage?.windows.map((window) => h(Bar, { key: window.label, window, thresholds: usage.thresholds }))
    );
    return h(
      "section",
      { className: "ui-card", style: { padding: "var(--space-4)", display: "grid", gap: "var(--space-3)" } },
      h(
        "div",
        { style: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-2)" } },
        h("h2", { style: { margin: 0 } }, name),
        status,
        lastSuccessAt !== null && h("span", { style: { ...caption, marginInlineStart: "auto" } }, `Updated ${time(lastSuccessAt)}`)
      ),
      ui.LoadingRegion ? h(ui.LoadingRegion, { pending: !usage && !error, label: `Loading ${name} usage` }, body) : !usage && !error ? h("span", { style: caption }, "Loading\u2026") : body
    );
  }
  return function UsagePage() {
    const snapshot = useSnapshot();
    const enabled = snapshot.providers.filter((p) => p.state !== null);
    const refresh = h(
      ui.Button,
      { size: "sm", loading: snapshot.refreshing, disabled: enabled.length === 0, onClick: () => void store.refresh() },
      "Refresh"
    );
    return h(
      "div",
      { style: { display: "grid", alignContent: "start", height: "100%", overflowY: "auto" } },
      ui.PanelHeader ? h(ui.PanelHeader, { title: "Subscription usage", actions: refresh }) : h(
        "div",
        { style: { display: "flex", alignItems: "center", padding: "var(--space-panel-inset)" } },
        h("h1", { style: { flex: 1, margin: 0 } }, "Subscription usage"),
        refresh
      ),
      h(
        "div",
        { style: { display: "grid", gap: "var(--space-4)", padding: "var(--space-panel-inset)", maxWidth: "48rem" } },
        enabled.length === 0 ? ui.EmptyState ? h(ui.EmptyState, { title: "No providers turned on", description: "Turn on a provider below to see its usage." }) : h("p", { style: caption }, "Turn on a provider below to see its usage.") : enabled.map(({ id, name, state }) => h(ProviderSection, { key: id, name, state })),
        h("h2", { style: { margin: "var(--space-2) 0 0" } }, "Settings"),
        h(
          SettingsGroup,
          null,
          h(IntervalSelect, {
            label: "Refresh every",
            variant: "preference",
            value: String(snapshot.refreshMinutes),
            onValueChange: (value) => store.setRefreshMinutes(Number(value)),
            options: REFRESH_MINUTE_OPTIONS.map((m) => ({ value: String(m), label: m === 1 ? "1 minute" : `${m} minutes` }))
          }),
          snapshot.providers.map(
            ({ id, name, state }) => h(SwitchRow, {
              key: id,
              label: name,
              description: `Show ${name} usage`,
              checked: state !== null,
              onCheckedChange: (on) => store.setEnabled(id, on)
            })
          )
        )
      )
    );
  };
}

// plugins/subscription-usage/src/usage.ts
var DEFAULT_THRESHOLDS = { warning: 75, critical: 90 };
var SignInError = class extends Error {
};
function isPercent(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
function requireWindows(provider, windows, required) {
  const missing = required.filter((label2) => !windows.some((w) => w.label === label2));
  if (missing.length) {
    throw new Error(`${provider} usage response format changed: no ${missing.join(" or ")} limit`);
  }
}

// plugins/subscription-usage/src/http.ts
async function getJson(host, url, headers, signInExpired, body) {
  const response = await host.request(
    body === void 0 ? { url, headers } : { url, method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) }
  );
  if (response.status === 401 || response.status === 403) throw new SignInError(signInExpired);
  if (response.status !== 200) throw new Error(`Usage request failed with HTTP ${response.status}`);
  return JSON.parse(response.body);
}

// plugins/subscription-usage/src/providers/claude.ts
var CLAUDE_USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
var RUN_CLI = "run claude to sign in again";
var CLAUDE_SIGN_IN_EXPIRED = `Claude Code sign-in expired; ${RUN_CLI}`;
var CLAUDE_CREDENTIALS_PATH = "~/.claude/.credentials.json";
function claudeAccessToken(keychainItem, now) {
  let oauth;
  try {
    oauth = keychainItem === null ? void 0 : JSON.parse(keychainItem)?.claudeAiOauth;
  } catch {
    oauth = void 0;
  }
  if (typeof oauth?.accessToken !== "string") {
    throw new SignInError(`No Claude Code sign-in found; ${RUN_CLI}`);
  }
  if (typeof oauth.expiresAt === "number" && oauth.expiresAt <= now) {
    throw new SignInError(CLAUDE_SIGN_IN_EXPIRED);
  }
  return oauth.accessToken;
}
function label(limit) {
  if (limit.kind === "session") return "5-hour";
  if (limit.kind === "weekly_all") return "Weekly";
  const model = limit.scope?.model?.display_name;
  if (limit.kind === "weekly_scoped" && typeof model === "string") return `Weekly (${model})`;
  return void 0;
}
function parseClaudeUsage(body) {
  const { limits, meter } = body ?? {};
  const windows = [];
  for (const limit of Array.isArray(limits) ? limits : []) {
    const name = label(limit);
    const used = isPercent(limit.percent_precise) ? limit.percent_precise : limit.percent;
    if (!name || !isPercent(used)) continue;
    const resetsAt = typeof limit.resets_at === "string" ? Date.parse(limit.resets_at) : NaN;
    windows.push({ label: name, usedPercent: used, resetsAt: Number.isNaN(resetsAt) ? null : resetsAt });
  }
  requireWindows("Claude", windows, ["5-hour", "Weekly"]);
  return {
    windows,
    thresholds: isPercent(meter?.warning) && isPercent(meter?.critical) ? { warning: meter.warning, critical: meter.critical } : DEFAULT_THRESHOLDS
  };
}
async function claudeCredentials(host) {
  const keychainItem = await host.runCommand("claude-credentials").catch(() => null);
  if (keychainItem !== null) return keychainItem;
  const file = await host.readFile?.(CLAUDE_CREDENTIALS_PATH).catch(() => void 0);
  return file ? new TextDecoder().decode(file) : null;
}
var claude = {
  id: "claude",
  name: "Claude Code",
  async fetch(host, now, signal) {
    const token = claudeAccessToken(await claudeCredentials(host), now);
    signal.throwIfAborted();
    const headers = { Authorization: `Bearer ${token}`, "anthropic-beta": "oauth-2025-04-20" };
    return parseClaudeUsage(await getJson(host, CLAUDE_USAGE_URL, headers, CLAUDE_SIGN_IN_EXPIRED));
  }
};

// plugins/subscription-usage/src/providers/codex.ts
var CODEX_USAGE_URL = "https://chatgpt.com/backend-api/wham/usage";
var CODEX_AUTH_PATH = "~/.codex/auth.json";
var RUN_CLI2 = "run codex to sign in again";
var CODEX_SIGN_IN_EXPIRED = `Codex sign-in expired; ${RUN_CLI2}`;
var WINDOW_LABELS = { 18e3: "5-hour", 604800: "Weekly" };
function codexAuth(authJson) {
  let tokens;
  try {
    tokens = authJson === null ? void 0 : JSON.parse(authJson)?.tokens;
  } catch {
    tokens = void 0;
  }
  if (typeof tokens?.access_token !== "string" || typeof tokens.account_id !== "string") {
    throw new SignInError(`No Codex ChatGPT sign-in found in ${CODEX_AUTH_PATH}; ${RUN_CLI2}`);
  }
  return { accessToken: tokens.access_token, accountId: tokens.account_id };
}
function parseCodexUsage(body) {
  const rateLimit = body?.rate_limit;
  const windows = [rateLimit?.primary_window, rateLimit?.secondary_window].filter((w) => typeof w?.limit_window_seconds === "number" && w.limit_window_seconds in WINDOW_LABELS).sort((a, b) => a.limit_window_seconds - b.limit_window_seconds).filter((w) => isPercent(w.used_percent)).map((w) => ({
    label: WINDOW_LABELS[w.limit_window_seconds],
    usedPercent: w.used_percent,
    resetsAt: typeof w.reset_at === "number" ? w.reset_at * 1e3 : null
  }));
  requireWindows("Codex", windows, ["5-hour", "Weekly"]);
  return { windows, thresholds: DEFAULT_THRESHOLDS };
}
var codex = {
  id: "codex",
  name: "Codex",
  async fetch(host, _now, signal) {
    const file = await host.readFile?.(CODEX_AUTH_PATH).catch(() => void 0);
    const auth = codexAuth(file ? new TextDecoder().decode(file) : null);
    signal.throwIfAborted();
    const headers = { Authorization: `Bearer ${auth.accessToken}`, "ChatGPT-Account-Id": auth.accountId, "User-Agent": "codex-cli" };
    return parseCodexUsage(await getJson(host, CODEX_USAGE_URL, headers, CODEX_SIGN_IN_EXPIRED));
  }
};

// plugins/subscription-usage/src/providers/gemini.ts
var GEMINI_MODELS_URL = "https://cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels";
var RUN_CLI3 = "run agy to sign in again";
var GEMINI_SIGN_IN_EXPIRED = `Antigravity sign-in expired; ${RUN_CLI3}`;
var KEYRING_PREFIX = "go-keyring-base64:";
function geminiAccessToken(keychainItem, now) {
  let token;
  try {
    const json = keychainItem?.startsWith(KEYRING_PREFIX) ? atob(keychainItem.slice(KEYRING_PREFIX.length)) : keychainItem;
    token = json == null ? void 0 : JSON.parse(json)?.token;
  } catch {
    token = void 0;
  }
  if (typeof token?.access_token !== "string") {
    throw new SignInError(`No Antigravity sign-in found; ${RUN_CLI3}`);
  }
  if (typeof token.expiry === "string" && Date.parse(token.expiry) <= now) {
    throw new SignInError(GEMINI_SIGN_IN_EXPIRED);
  }
  return token.access_token;
}
var POOLS = { MODEL_PROVIDER_GOOGLE: "Gemini", MODEL_PROVIDER_ANTHROPIC: "Claude" };
function meteredWindow(label2, { quotaInfo }) {
  const resetsAt = typeof quotaInfo?.resetTime === "string" ? Date.parse(quotaInfo.resetTime) : NaN;
  const remaining = quotaInfo?.remainingFraction === void 0 ? 0 : quotaInfo.remainingFraction;
  if (Number.isNaN(resetsAt) || typeof remaining !== "number" || !(remaining >= 0 && remaining <= 1)) return void 0;
  return { label: label2, usedPercent: Math.round((1 - remaining) * 1e3) / 10, resetsAt };
}
function parseGeminiUsage(body) {
  const models = Object.values(body?.models ?? {});
  const windows = Object.entries(POOLS).flatMap(
    ([provider, label2]) => models.filter((m) => m?.modelProvider === provider).map((m) => meteredWindow(label2, m)).filter((w) => w !== void 0).sort((a, b) => b.usedPercent - a.usedPercent).slice(0, 1)
  );
  requireWindows("Gemini", windows, ["Gemini"]);
  return { windows, thresholds: DEFAULT_THRESHOLDS };
}
var gemini = {
  id: "gemini",
  name: "Gemini",
  async fetch(host, now, signal) {
    const token = geminiAccessToken(await host.runCommand("gemini-credentials").catch(() => null), now);
    signal.throwIfAborted();
    const headers = { Authorization: `Bearer ${token}`, "User-Agent": "antigravity" };
    return parseGeminiUsage(await getJson(host, GEMINI_MODELS_URL, headers, GEMINI_SIGN_IN_EXPIRED, {}));
  }
};

// plugins/subscription-usage/src/providers/index.ts
var PROVIDERS = [claude, codex, gemini];

// plugins/subscription-usage/src/store.ts
var EMPTY = { usage: null, lastSuccessAt: null, error: null, needsSignIn: false };
function createStore(providers, host, storage, now = Date.now) {
  const entries = /* @__PURE__ */ new Map();
  const listeners = /* @__PURE__ */ new Set();
  let refreshMinutes = readRefreshMinutes(storage);
  let timer;
  let running = false;
  let snapshot;
  const publish = () => {
    snapshot = {
      providers: providers.map(({ id, name }) => ({ id, name, state: entries.get(id)?.state ?? null })),
      refreshing: [...entries.values()].some((entry) => entry.inFlight),
      refreshMinutes
    };
    for (const listener of listeners) listener();
  };
  const newEntry = () => ({ state: EMPTY, inFlight: null, controller: new AbortController() });
  function load(provider, entry) {
    entry.inFlight ??= (async () => {
      let next;
      try {
        next = { usage: await provider.fetch(host, now(), entry.controller.signal), lastSuccessAt: now(), error: null, needsSignIn: false };
      } catch (error) {
        next = { ...entry.state, error: error instanceof Error ? error.message : String(error), needsSignIn: error instanceof SignInError };
      }
      entry.inFlight = null;
      if (entries.get(provider.id) !== entry) return;
      entry.state = next;
      publish();
    })();
    publish();
    return entry.inFlight;
  }
  function refresh() {
    return Promise.all(
      providers.flatMap((provider) => {
        const entry = entries.get(provider.id);
        return entry ? [load(provider, entry)] : [];
      })
    ).then(() => void 0);
  }
  function schedule() {
    clearInterval(timer);
    if (running) timer = setInterval(() => void refresh(), refreshMinutes * 6e4);
  }
  for (const { id } of providers) if (readEnabled(storage, id)) entries.set(id, newEntry());
  publish();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    refresh,
    /** Refreshes now and then on the interval; returns the stop function. */
    start() {
      running = true;
      schedule();
      void refresh();
      return () => {
        running = false;
        schedule();
        for (const entry of entries.values()) entry.controller.abort();
        entries.clear();
      };
    },
    setRefreshMinutes(minutes) {
      writeRefreshMinutes(storage, minutes);
      refreshMinutes = readRefreshMinutes(storage);
      schedule();
      publish();
    },
    setEnabled(id, enabled) {
      const provider = providers.find((p) => p.id === id);
      if (!provider) return;
      writeEnabled(storage, id, enabled);
      const entry = entries.get(id);
      if (enabled && !entry) {
        const fresh = newEntry();
        entries.set(id, fresh);
        void load(provider, fresh);
      } else if (!enabled && entry) {
        entry.controller.abort();
        entries.delete(id);
        publish();
      }
    }
  };
}
var iso = (ms) => ms === null ? null : new Date(ms).toISOString();
function usageReport(snapshot) {
  return Object.fromEntries(
    snapshot.providers.flatMap(({ id, name, state }) => {
      if (!state) return [];
      const { usage, lastSuccessAt, error, needsSignIn } = state;
      const status = error ? usage ? "stale" : "error" : usage ? "ok" : "loading";
      const windows = (usage?.windows ?? []).map((w) => ({ label: w.label, usedPercent: w.usedPercent, resetsAt: iso(w.resetsAt) }));
      return [[id, { name, status, lastSuccessAt: iso(lastSuccessAt), error, needsSignIn, windows }]];
    })
  );
}

// plugins/subscription-usage/src/plugin.ts
var inject = ["react", "host", "pages", "agents"];
function apply(ctx) {
  const React = ctx.react;
  const store = createStore(PROVIDERS, ctx.host, localStorage);
  ctx.effect(() => store.start());
  const useSnapshot = () => React.useSyncExternalStore(store.subscribe, store.getSnapshot);
  const plainUi = {
    Button: (p) => React.createElement("button", { type: "button", disabled: p.disabled || p.loading, onClick: p.onClick }, p.children)
  };
  ctx.pages.register({
    id: "usage",
    title: "Subscription usage",
    primary: true,
    component: usagePage(React, ctx.reflect.get("ui") ?? plainUi, store, useSnapshot)
  });
  ctx.agents.addTool({
    name: "subscription_usage_get",
    description: "Read how much of the owner's AI subscription limits (such as Claude Code, Codex and Gemini) is used: for each enabled provider, percent used and reset time per limit window, when the numbers were last fetched, and whether they're stale. Use it before starting large work.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    call: async () => JSON.stringify(usageReport(store.getSnapshot()), null, 2)
  });
}
export {
  apply,
  inject
};
