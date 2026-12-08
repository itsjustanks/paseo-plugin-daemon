# Project-relative navigation

Reference studied: installed BB File Manager source at commit `413d214cfeea09572450ed8dd3d116b1dd33308c`, especially `plugins/file-manager/PATHBAR-SPEC.md`, `components/PathBar.tsx` and the existing breadcrumb/reveal semantics.

The project Explorer adds:

- Clickable folder breadcrumbs and an Edit path form. Blank, `.` or `./` means the current project root. Paths such as `src/example.ts` open the file; folder paths expand and select that folder. Absolute/home/URL paths, traversal, Git metadata and recovery directories are refused.
- Existing `projectActionInspect` validates non-root navigation, binding the request to the registered project ID and exact root. No new server endpoint, disk write or less restrictive fallback is introduced. Links remain refused by the existing inspector.
- Reveal active file expands its ancestors and returns the phone view to the tree. It does not close/recreate the editor. Explicit hidden-path navigation/reveal enables hidden rows so the target is visible.
- Accessible Show hidden files switch. The initial value remains true, preserving the previous Explorer behavior. It filters already loaded rows/search results, leaving infinite-query pages, expanded paths, selection and drafts intact. It is local to the current Explorer instance, not a new persisted preference.
- Per-row Properties buttons show only available listing metadata: relative path, kind, logical bytes, modification timestamp and measured allocated size/time with partial lower-bound wording. No owner, permission, target or recursive size is guessed; refresh the directory to update the snapshot.

This is intentionally narrower than BB's home-wide file manager: no absolute path navigation, external opener, shell unescaping, completions, new history store or drag/drop breadcrumb moves. Existing project creation/rename/move controls are unchanged.

Verification: focused Explorer tests plus temporary-file guard tests; synthetic desktop and 390px browser fixture. Full project TypeScript can currently fail on missing `server/secret-consent` and `server/secrets-mcp/register` imported by pre-existing Secrets code. A scoped config extending the real project settings checks this change and its dependencies without altering those settings.
