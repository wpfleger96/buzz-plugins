import type * as ReactTypes from "react";
import { REFRESH_MINUTE_OPTIONS } from "./settings";
import type { ProviderState, Snapshot, Store } from "./store";
import type { Thresholds, UsageWindow } from "./usage";

type React = typeof ReactTypes;
type Node = ReactTypes.ReactNode;
type Props = Record<string, unknown> & { children?: Node };
type Control = (props: Props) => Node;

/** The host controls the page uses (`ctx.reflect.get("ui")`). All but `Button`
 * are optional; older hosts get plain elements instead. */
export type HostUi = Partial<
  Record<"Badge" | "EmptyState" | "LoadingRegion" | "PanelHeader" | "Select" | "SettingsGroup" | "SwitchPreferenceRow", Control>
> & { Button: Control };

const time = (ms: number) => new Date(ms).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

/** Solid status colors, the ones Buzz's own meters and status icons use. */
function barColor(percent: number, { warning, critical }: Thresholds) {
  if (percent >= critical) return "var(--border-danger)";
  if (percent >= warning) return "var(--icon-status-progress)";
  return "var(--icon-status-complete)";
}

export function usagePage(React: React, ui: HostUi, store: Store, useSnapshot: () => Snapshot) {
  const h = React.createElement;
  const caption = { color: "var(--text-subtle)", fontVariantNumeric: "tabular-nums" };

  const Badge: Control = ui.Badge ?? ((p) => h("span", { style: caption }, p.children));
  const SettingsGroup: Control = ui.SettingsGroup ?? ((p) => h("div", { className: "ui-card", style: { display: "grid" } }, p.children));
  const SwitchRow: Control =
    ui.SwitchPreferenceRow ??
    ((p) =>
      h(
        "label",
        { style: { display: "flex", justifyContent: "space-between", padding: "var(--space-2) var(--space-3)" } },
        p.label as string,
        h("input", { type: "checkbox", checked: p.checked, onChange: () => (p.onCheckedChange as (c: boolean) => void)(!p.checked) }),
      ));
  const IntervalSelect: Control =
    ui.Select ??
    ((p) =>
      h(
        "label",
        { style: { display: "flex", justifyContent: "space-between", padding: "var(--space-2) var(--space-3)" } },
        p.label as string,
        h(
          "select",
          { value: p.value, onChange: (e: ReactTypes.ChangeEvent<HTMLSelectElement>) => (p.onValueChange as (v: string) => void)(e.target.value) },
          (p.options as { value: string; label: string }[]).map((o) => h("option", { key: o.value, value: o.value }, o.label)),
        ),
      ));

  function Bar({ window, thresholds }: { window: UsageWindow; thresholds: Thresholds }) {
    const percent = Math.round(window.usedPercent);
    return h(
      "div",
      { style: { display: "grid", gap: "var(--space-1)" } },
      h(
        "div",
        { style: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "var(--space-2)" } },
        h("span", { style: { color: "var(--text-standard)" } }, window.label),
        h("span", { style: { ...caption, color: "var(--text-standard)" } }, `${percent}% used`),
      ),
      h(
        "div",
        {
          role: "meter",
          "aria-label": `${window.label} usage`,
          "aria-valuenow": percent,
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          style: { height: "var(--space-1h)", borderRadius: "var(--radius-pill)", background: "var(--affordance-subtle)", overflow: "hidden" },
        },
        h("div", {
          style: { width: `${Math.min(percent, 100)}%`, height: "100%", borderRadius: "inherit", background: barColor(percent, thresholds) },
        }),
      ),
      window.resetsAt !== null && h("span", { style: caption }, `Resets ${time(window.resetsAt)}`),
    );
  }

  function ProviderSection({ name, state }: { name: string; state: ProviderState }) {
    const { usage, lastSuccessAt, error, needsSignIn } = state;
    const status = error && h(Badge, { tone: usage ? "warning" : "danger" }, needsSignIn ? "Sign in needed" : usage ? "Stale" : "Error");
    const body = h(
      "div",
      { style: { display: "grid", gap: "var(--space-4)" } },
      error && h("p", { style: { margin: 0, color: usage ? "var(--text-warning)" : "var(--text-danger)" } }, error),
      usage?.windows.map((window) => h(Bar, { key: window.label, window, thresholds: usage.thresholds })),
    );
    return h(
      "section",
      { className: "ui-card", style: { padding: "var(--space-4)", display: "grid", gap: "var(--space-3)" } },
      h(
        "div",
        { style: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-2)" } },
        h("h2", { style: { margin: 0 } }, name),
        status,
        lastSuccessAt !== null && h("span", { style: { ...caption, marginInlineStart: "auto" } }, `Updated ${time(lastSuccessAt)}`),
      ),
      ui.LoadingRegion
        ? h(ui.LoadingRegion, { pending: !usage && !error, label: `Loading ${name} usage` }, body)
        : !usage && !error
          ? h("span", { style: caption }, "Loading…")
          : body,
    );
  }

  return function UsagePage() {
    const snapshot = useSnapshot();
    const enabled = snapshot.providers.filter((p) => p.state !== null);
    const refresh = h(
      ui.Button,
      { size: "sm", loading: snapshot.refreshing, disabled: enabled.length === 0, onClick: () => void store.refresh() },
      "Refresh",
    );
    return h(
      "div",
      { style: { display: "grid", alignContent: "start", height: "100%", overflowY: "auto" } },
      ui.PanelHeader
        ? h(ui.PanelHeader, { title: "Subscription usage", actions: refresh })
        : h(
            "div",
            { style: { display: "flex", alignItems: "center", padding: "var(--space-panel-inset)" } },
            h("h1", { style: { flex: 1, margin: 0 } }, "Subscription usage"),
            refresh,
          ),
      h(
        "div",
        { style: { display: "grid", gap: "var(--space-4)", padding: "var(--space-panel-inset)", maxWidth: "48rem" } },
        enabled.length === 0
          ? ui.EmptyState
            ? h(ui.EmptyState, { title: "No providers turned on", description: "Turn on a provider below to see its usage." })
            : h("p", { style: caption }, "Turn on a provider below to see its usage.")
          : enabled.map(({ id, name, state }) => h(ProviderSection, { key: id, name, state: state! })),
        h("h2", { style: { margin: "var(--space-2) 0 0" } }, "Settings"),
        h(
          SettingsGroup,
          null,
          h(IntervalSelect, {
            label: "Refresh every",
            variant: "preference",
            value: String(snapshot.refreshMinutes),
            onValueChange: (value: string) => store.setRefreshMinutes(Number(value)),
            options: REFRESH_MINUTE_OPTIONS.map((m) => ({ value: String(m), label: m === 1 ? "1 minute" : `${m} minutes` })),
          }),
          snapshot.providers.map(({ id, name, state }) =>
            h(SwitchRow, {
              key: id,
              label: name,
              description: `Show ${name} usage`,
              checked: state !== null,
              onCheckedChange: (on: boolean) => store.setEnabled(id, on),
            }),
          ),
        ),
      ),
    );
  };
}
