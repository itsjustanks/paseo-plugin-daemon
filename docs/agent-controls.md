# Agent controls integration

This module uses the installed public `@getpaseo/plugin` / `@getpaseo/client` 0.11.1 contracts. No
daemon-private imports, live schema edits, BB config writes, provider-default overrides, startup model calls,
timers, or background agent creation.

## Open agent controls

Open Tools → Settings → Agent controls and skill classifier. Open Agent controls in a chat for workspace
classification and context diagnostics.

Contracts exported from `shared/agent-controls.ts`:

- `agentControlsSettings`: version 1, host-scoped preferences and category assignments. Defaults: 80% warning
  threshold, empty classifier provider/model, empty categories. Blank model resolves only the current catalog
  entry marked `isDefault`. The public SDK requires `provider/model`; if the catalog has no declared default,
  the action requests an explicit selection instead of guessing. Settings updates use the SDK revision and
  preserve other fields.
- `agentControlsDiagnostics`: native visible-agent count (marked partial if paginated), native Git throttle, and
  optional agent context usage. Reads only; does not open sessions or send turns.
- `agentClassifierModels`: native model catalog for a selected provider, with explicit errors.
- `suggestSkillCategory`: exact existing placement first, then an unambiguous same-prefix family match.
  `useModel: true` explicitly authorizes a single separate native classifier chat in the supplied workspace,
  only if the free paths did not answer. It returns a suggestion, never a stored assignment. Below 0.8
  confidence or malformed output goes to review.

## Exact limits and behavior

1. The public SDK has no `compact` operation. No auto-compact toggle or automatic `/compact` prompt is offered.
   The warning threshold is functional in diagnostics when opened/refreshed; there is no background monitor.
   Native provider compaction remains the provider's responsibility.
2. The public SDK has no global/per-host agent admission or concurrency-setting API. Do not substitute an
   `agent.create` hook: it cannot gate turns/resumes and would imply a limit it does not enforce. Existing
   native Git throttling is displayed read-only; its limits are distinct from agent limits and are not in the
   public patch schema. This module neither changes nor bypasses existing scheduler limits.
3. Categories belong to Tools settings on this host. This does not implement BB's hub publication, category
   sync, MCP catalog sync, or deletion. Existing Tools skill/MCP features remain the integration point for those
   operations. Neither discovery nor classification edits original skills. The UI does not overwrite existing
   assignments.
4. Provider/model preferences affect only the explicit classifier action, never unrelated agents, metadata
   generation, or provider defaults. The classifier is a visible native chat, not a hidden worker. It retains
   history and exposes an Open chat action. Its prompt requests no tools and supplies no preapproved MCP tools;
   the SDK does not provide a universal deny-all provider-native tool policy. Provider permissions still apply;
   this is not a sandbox guarantee.
5. Classifier runs are serialized within this contribution. A private atomic 0600 state file under
   `$PASEO_HOME/plugin-data/agent-controls/classifier.json` records the last active classifier. A
   timed-out/permission/error response retains the chat, with no cancel/archive/retry. Subsequent runs re-read
   that agent's native status, including after plugin restart, and refuse while running/unknown. An unreadable
   state file fails closed. There is a small create-to-state-write crash window; no durable native transaction
   or auto-recovery is claimed. This is not cross-process or cross-host admission control.
6. Reading provider models is free of model turns. Clicking Run model may incur provider usage. Settings load,
   diagnostics, family matching, remount/restart, and the test suite never request paid work.

## Verification

Focused Vitest fixtures mock the public SDK; they do not run paid turns or create real agents. Tests cover
defaults and persistence across contribution restart, context validation, partial/unavailable diagnostics,
family conflicts and preserved placements, configured/default model routing, stale model rejection, review
thresholds, retained timeouts across restart, and UI persistence/overwrite guards. Full project TypeScript
validates against the installed public declarations. Live model behavior, native daemon restart, and visual
device review are not exercised by these fixtures.
