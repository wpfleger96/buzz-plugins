# buzz-plugins

Personal [Buzz](https://github.com/block/buzz-app) plugins, written in TypeScript.

Each plugin lives in `plugins/<name>/` and builds into `dist/<name>/`, a folder with `manifest.json` and a single self-contained `plugin.js`, as Buzz plugin API v1 requires.

```sh
npm ci
just build   # dist/<name>/
just test
just lint    # TypeScript type check
```

## Installing a plugin

Every push to `main` runs the Publish workflow, which builds all plugins and commits the output to the `dist` branch: one folder per plugin holding `manifest.json` and `plugin.js`. Buzz installs straight from that branch; it never builds anything itself.

1. In Buzz, open **Settings → Plugins → Manage plugins** and choose **Add**.
2. Under Git, enter repository `wpfleger96/buzz-plugins`, branch `dist`, and the plugin's folder (for example `subscription-usage`).
3. Review the host access the plugin asks for and confirm.

### Updates

Plugins that set `"updates": { "defaultEnabled": true }` in their manifest are checked for new commits on `dist` about hourly while Buzz is open. When a merge to `main` changes a plugin's build, Buzz offers it as an update to review and approve; nothing installs on its own. You can also check at any time with the plugin's **Update** button, and turn update checks off per plugin in Settings. An update that changes the manifest's `host` access shows the new access in its review.

### Developing locally

Run `just build`, then add `dist/<name>` with **Add → Browse** under Add from folder (Browse, not drag and drop, so it stays reloadable). After a rebuild, reload the plugin from Settings; a `host` change needs the plugin's **Update** instead. Buzz allows one source per plugin id, so remove a Git install before adding the same plugin from a folder, and the other way round. Settings a plugin keeps in `localStorage`, such as subscription-usage's interval and switches, carry over.

## Plugins

### subscription-usage

A **Subscription usage** page in the left navigation showing how much of your Claude Code, Codex and Gemini subscription limits you've used: the 5-hour and weekly windows for Claude Code and Codex, plus Claude's model-specific weekly limit, and Antigravity's Gemini and Claude model quotas. Bars are green, turning amber at 75% and red at 90%.

It reuses the sign-ins the CLIs already have, so there's nothing to configure:

- **Claude Code:** reads the OAuth token from the `Claude Code-credentials` keychain item (via the macOS `security` command), or from `~/.claude/.credentials.json` on Linux, and calls `https://api.anthropic.com/api/oauth/usage`.
- **Codex:** reads `~/.codex/auth.json` and calls `https://chatgpt.com/backend-api/wham/usage`.
- **Gemini:** reads the Google token Antigravity keeps in the `gemini` keychain item and calls `https://cloudcode-pa.googleapis.com/v1internal:fetchAvailableModels`. The token lasts an hour and only Antigravity refreshes it, so the numbers go stale when no Antigravity agent has run for a while.

No request spends usage. The plugin never refreshes a token, so it can't sign any CLI out; when a token has expired, the page keeps the last numbers, marks them stale, and asks you to run that CLI. All three endpoints are undocumented and could change.

Each provider has an on/off switch on the page; a provider that is off is never fetched and is left out of the agent tool. It refreshes every 5 minutes by default; change the interval on the page or use **Refresh**. Agents can read the same numbers with the `subscription_usage_get` tool.

To add a provider (for example GitHub Copilot), write `plugins/subscription-usage/src/providers/<name>.ts` exporting a `Provider` (`id`, `name`, `fetch`), add it to `PROVIDERS` in `providers/index.ts`, and declare its keychain command, files or origins in `manifest.json`. The page and agent tool pick it up without changes; the new host access needs the plugin's **Update** in Buzz.
