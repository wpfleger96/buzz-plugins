import type * as ReactTypes from "react";
import type { Host } from "./http";
import { type HostUi, usagePage } from "./page";
import { PROVIDERS } from "./providers";
import { createStore, usageReport } from "./store";

type React = typeof ReactTypes;

/** The parts of Buzz's plugin context this plugin uses (API v1). */
type Context = Readonly<{
  react: React;
  host: Host;
  effect(start: () => () => void): void;
  reflect: { get(name: "ui"): HostUi | undefined };
  pages: { register(page: { id: string; title: string; primary: boolean; component: () => unknown }): void };
  agents: {
    addTool(tool: { name: string; description: string; inputSchema: Record<string, unknown>; call(): Promise<string> }): void;
  };
}>;

export const inject = ["react", "host", "pages", "agents"];

export function apply(ctx: Context) {
  const React = ctx.react;
  const store = createStore(PROVIDERS, ctx.host, localStorage);
  ctx.effect(() => store.start());

  const useSnapshot = () => React.useSyncExternalStore(store.subscribe, store.getSnapshot);
  const plainUi: HostUi = {
    Button: (p) => React.createElement("button", { type: "button", disabled: p.disabled || p.loading, onClick: p.onClick }, p.children),
  };

  ctx.pages.register({
    id: "usage",
    title: "Subscription usage",
    primary: true,
    component: usagePage(React, ctx.reflect.get("ui") ?? plainUi, store, useSnapshot),
  });

  ctx.agents.addTool({
    name: "subscription_usage_get",
    description:
      "Read how much of the owner's AI subscription limits (such as Claude Code, Codex and Gemini) is used: for each enabled provider, percent used and reset time per limit window, when the numbers were last fetched, and whether they're stale. Use it before starting large work.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    call: async () => JSON.stringify(usageReport(store.getSnapshot()), null, 2),
  });
}
