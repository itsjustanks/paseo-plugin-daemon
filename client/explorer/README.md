# Project Explorer

`ProjectFiles` embeds a project-rooted Explorer immediately. `tree.tsx` loads each
expanded branch independently, appends RPC pages, and follows search/reopen paths
through later pages. Collapse does not change sibling context. `editor.tsx` keeps
one mounted editor per open path so tab switching preserves unsaved drafts.
Closing a dirty tab requires confirmation. New file and New folder use the selected
directory; a newly created file opens immediately in edit mode. Save/delete retain the revision captured
when editing/confirmation started. Only the existing public project RPCs touch files.

State keys include host, project ID and project root. A bounded in-memory session
cache retains tab paths and expansions when leaving/revisiting Files; it stores no
file contents. Unmounting Files drops unsaved drafts. Reloading the application
resets this session cache. Symlinks and special files remain non-traversable.

## Folder reference and differences

Reference: the installed `folder` path in the checkout's sibling `installed.json`,
resolved during this task to:
`/home/ankit/.local/state/paseo-ovh/plugins/folder/a4ee0283-54e6-4b36-a3b7-2264c607e01a/checkout`.
Reviewed `client/panel.tsx`, `client/editor.tsx`, `client/web.ts` and
`assets/screenshots/explorer-en-dark.png`. The layout/interaction adaptation keeps
compact indented rows, inline expansion, persistent sibling context, and multiple
open files beside the tree. Folder's MIT notice is retained in `FOLDER-LICENSE`.

This is an independent adapter to Superpowers' project-scoped RPCs, not an import
of Folder's daemon, private DOM bridges or capability/session service. It uses
Paseo's public React Native UI/icon exports and RPC hooks. Optional Open in Paseo
opens the exact absolute file through the supplied workspace callback.

Folder's desktop mounts, native filesystem integration, transfers, uploads,
clipboard operations, rename/move, terminal launch, trash management, compare/diff,
and native syntax-aware editor remain standalone. The inline editor here previews
text/images and edits bounded text with revision checks; it is not the native
syntax-aware editor. There is no Open Folder launcher or grant flow in Files.

Keyboard: Enter/Space activate; tree arrows expand/collapse and move focus;
Home/End reach the first/last visible row. Tabs support Enter/Space, arrows and
Home/End. Mobile uses Back to Explorer without resetting the tree or open tabs.

## Verification

Run `host-test -- npx vitest run tests/project-explorer.test.tsx tests/project-browser.test.ts`.
Run `host-build --check -- npx tsc --noEmit`.
The tests use synthetic paths and mocked UI RPCs. Existing server tests create
only disposable temporary fixture directories, including symlink escape and
revision-conflict checks. No actual projects are modified.

Visual fixture: `tests/ui/explorer.html` with `tests/ui/explorer.vite.config.mts`.
When preview capacity is unavailable, `tests/ui/explorer-bundle.mjs` creates a
self-contained synthetic bundle for a local browser file. See
`evidence/explorer/README.md` for capture provenance and limits.

## Integration dependency

New file passes `kind="file"` to the shared `ProjectFolderForm`. Its implementation
and the registered `projectCreateFile` RPC are owned by sibling worker
`thr_q8uzg6v5yw` through the parent. This commit deliberately does not change that
form or any shared/server contract. The Explorer test asserts the form props and
simulates its successful callback; end-to-end New file requires that sibling
change. Folder creation retains the existing default form behavior.
