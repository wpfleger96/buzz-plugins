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

1. Run `just build`.
2. In Buzz, open **Settings → Plugins → Manage plugins**, choose **Add**, then **Browse** under Add from folder, and pick `dist/<name>`. Use **Browse** rather than dragging the folder in, so a rebuilt plugin can be reloaded in place.
3. Review the host access the plugin asks for and confirm.

After a rebuild, reload the plugin from Settings. A change to `manifest.json`'s `host` section needs the plugin's **Update** instead.

## Plugins

### subscription-usage

A **Subscription usage** page in the left navigation showing how much of your Claude Code and Codex subscription limits you've used: the 5-hour and weekly windows for both, plus Claude's model-specific weekly limit. Bars turn amber at 75% and red at 90%. The nav entry's badge shows the highest percent used across all windows.

It reuses the sign-ins the CLIs already have, so there's nothing to configure:

- **Claude Code:** reads the OAuth token from the `Claude Code-credentials` keychain item (via the macOS `security` command) and calls `https://api.anthropic.com/api/oauth/usage`.
- **Codex:** reads `~/.codex/auth.json` and calls `https://chatgpt.com/backend-api/wham/usage`.

Neither request spends usage. The plugin never refreshes a token, so it can't sign either CLI out; when a token has expired, the page keeps the last numbers, marks them stale, and asks you to run that CLI. Both endpoints are undocumented and could change.

Each provider has an on/off switch on the page; a provider that is off is never fetched and is left out of the badge and the agent tool. It refreshes every 5 minutes by default; change the interval on the page or use **Refresh**. Agents can read the same numbers with the `subscription_usage_get` tool. macOS only, since the Claude token lives in the macOS keychain.

To add a provider (for example Gemini), write `plugins/subscription-usage/src/providers/<name>.ts` exporting a `Provider` (`id`, `name`, `fetch`), add it to `PROVIDERS` in `providers/index.ts`, and declare its keychain command, files or origins in `manifest.json`. The page, badge and agent tool pick it up without changes; the new host access needs the plugin's **Update** in Buzz.
