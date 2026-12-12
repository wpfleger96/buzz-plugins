import type * as ReactTypes from "react";
import { REFRESH_MINUTE_OPTIONS } from "./settings";
import type { Host } from "./http";
import { PROVIDERS } from "./providers";
import { createStore, highestPercentUsed, type ProviderState, type Store, usageReport } from "./store";
import type { Thresholds, UsageWindow } from "./usage";

type React = typeof ReactTypes;

/** The parts of Buzz's plugin context this plugin uses (API v1). */
type Context = Readonly<{
  react: React;
  host: Host;
  effect(start: () => () => void): void;
  pages: { register(page: { id: string; title: string; primary: boolean; component: () => unknown; badge?: () => unknown }): void };
  agents: {
    addTool(tool: { name: string; description: string; inputSchema: Record<string, unknown>; call(): Promise<string> }): void;
  };
}>;

export const inject = ["react", "host", "pages", "agents"];

export function apply(ctx: Context) {
  const React = ctx.react;
  const h = React.createElement;
  const store = createStore(PROVIDERS, ctx.host, localStorage);
  ctx.effect(() => store.start());

  const useSnapshot = () => React.useSyncExternalStore(store.subscribe, store.getSnapshot);

  ctx.pages.register({
    id: "usage",
    title: "Subscription usage",
    primary: true,
    component: () => h(UsagePage, { React, store, snapshot: useSnapshot() }),
    badge: () => {
      const highest = highestPercentUsed(useSnapshot());
      return highest === null ? null : h("span", null, `${Math.round(highest)}%`);
    },
  });

  ctx.agents.addTool({
    name: "subscription_usage_get",
    description:
      "Read how much of the owner's AI subscription limits (such as Claude Code and Codex) is used: for each enabled provider, percent used and reset time per limit window, when the numbers were last fetched, and whether they're stale. Use it before starting large work.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    call: async () => JSON.stringify(usageReport(store.getSnapshot()), null, 2),
  });
}

const time = (ms: number) => new Date(ms).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

function barColor(percent: number, { warning, critical }: Thresholds) {
  if (percent >= critical) return "var(--affordance-danger)";
  if (percent >= warning) return "var(--affordance-warning)";
  return "var(--affordance-accent)";
}

function UsagePage({ React, store, snapshot }: { React: React; store: Store; snapshot: ReturnType<Store["getSnapshot"]> }) {
  const h = React.createElement;
  return h(
    "div",
    { style: { padding: "var(--space-panel-inset)", display: "grid", gap: "var(--space-panel-inset)", overflowY: "auto" } },
    h(
      "div",
      { style: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-2)" } },
      h("h1", { style: { flex: 1, margin: 0 } }, "Subscription usage"),
      h(
        "label",
        { style: { color: "var(--text-secondary)" } },
        "Refresh every ",
        h(
          "select",
          {
            value: snapshot.refreshMinutes,
            onChange: (event: ReactTypes.ChangeEvent<HTMLSelectElement>) => store.setRefreshMinutes(Number(event.target.value)),
          },
          REFRESH_MINUTE_OPTIONS.map((m) => h("option", { key: m, value: m }, m === 1 ? "1 minute" : `${m} minutes`)),
        ),
      ),
      h("button", { type: "button", disabled: snapshot.refreshing, onClick: () => void store.refresh() }, snapshot.refreshing ? "Refreshing…" : "Refresh"),
    ),
    h(
      "div",
      { style: { display: "flex", flexWrap: "wrap", gap: "var(--space-panel-inset)" } },
      snapshot.providers.map(({ id, name, state }) =>
        h(
          "label",
          { key: id, style: { display: "flex", alignItems: "center", gap: "4px" } },
          h("input", { type: "checkbox", checked: state !== null, onChange: () => store.setEnabled(id, state === null) }),
          name,
        ),
      ),
    ),
    snapshot.providers.every((p) => p.state === null) &&
      h("p", { style: { margin: 0, color: "var(--text-secondary)" } }, "Turn on a provider to see its usage."),
    snapshot.providers.map(({ id, name, state }) => state && h(ProviderCard, { key: id, React, name, state })),
  );
}

function ProviderCard({ React, name, state }: { React: React; name: string; state: ProviderState }) {
  const h = React.createElement;
  const { usage, lastSuccessAt, error } = state;
  return h(
    "section",
    { className: "ui-card", style: { padding: "var(--space-panel-inset)", display: "grid", gap: "var(--space-2)" } },
    h(
      "div",
      { style: { display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "var(--space-2)" } },
      h("h2", { style: { flex: 1, margin: 0 } }, name),
      h(
        "span",
        { style: { color: "var(--text-tertiary)" } },
        lastSuccessAt === null ? (error ? "Never updated" : "Loading…") : `${error ? "Stale · " : ""}Updated ${time(lastSuccessAt)}`,
      ),
    ),
    error && h("p", { style: { margin: 0, color: usage ? "var(--text-warning)" : "var(--text-danger)" } }, error),
    usage?.windows.map((window) => h(Bar, { key: window.label, React, window, thresholds: usage.thresholds, stale: Boolean(error) })),
  );
}

function Bar({ React, window, thresholds, stale }: { React: React; window: UsageWindow; thresholds: Thresholds; stale: boolean }) {
  const h = React.createElement;
  const percent = Math.round(window.usedPercent);
  return h(
    "div",
    { style: { display: "grid", gap: "4px", opacity: stale ? 0.6 : 1 } },
    h(
      "div",
      { style: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "var(--space-2)" } },
      h("span", null, `${window.label}: ${percent}% used`),
      window.resetsAt !== null && h("span", { style: { color: "var(--text-secondary)" } }, `resets ${time(window.resetsAt)}`),
    ),
    h(
      "div",
      {
        role: "progressbar",
        "aria-label": `${window.label} usage`,
        "aria-valuenow": percent,
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        style: { height: "8px", borderRadius: "4px", background: "var(--border-standard)", overflow: "hidden" },
      },
      h("div", {
        style: { width: `${Math.min(percent, 100)}%`, height: "100%", background: barColor(percent, thresholds) },
      }),
    ),
  );
}
