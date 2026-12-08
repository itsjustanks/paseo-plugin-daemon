# Explorer verification evidence

2026-12-08. All source changes are in the supplied isolated Explorer checkout.

- `desktop.png`: Mac mini Ego browser, 1440 × 900, dark theme. Client branch stays
  expanded with siblings visible; project-files.tsx and kit.tsx are separate tabs.
- `mobile-editor.png`: same browser, 390 × 844. Inline unsaved edit, two open tabs,
  Back to Explorer. Draft survived switching away and returning.
- `mobile-tree.png`: same session after Back. Client branch and file selection
  remain visible. These are browser mobile viewports, not native iOS captures.
- Installed comparison reference was Folder's `assets/screenshots/explorer-en-dark.png`.
  It is a visual reference with different data/viewport, not a pixel regression baseline.
- Browser keyboard observation: left collapses client, right expands it, down focuses
  client/project-files.tsx, Space opens the file. The fixture never contacts a daemon
  or touches project files. All changes are in-memory mock RPCs.

The guarded dev server refused due to preview capacity; none started. No other
preview was stopped. A guarded esbuild fixture bundle was instead transferred to
a task-specific Mac temporary HTML file for Ego to read without any server.
The browser Space is closed after review. `mini-01.mjs` through `mini-05.mjs` record
capture actions; generated fixture.js/fixture.html are reproducible, uncommitted
artifacts. No browser storage or credentials are included.

Guarded checks: 13 Explorer interaction tests plus 9 existing project-browser tests
passed (22 total); repository TypeScript check passed. These verify tree expansion,
manual/search pagination, exact-path reads, multiple tabs, draft revisit, mobile
Back, folder placement, confirmed deletion, stale revisions, keyboard behavior,
project isolation, session revisit and read-only previews. Server tests verify
confinement, symlink restrictions, bounded previews and expected revisions.

New file integration test covers the selected-directory form contract and opening
the returned file for immediate editing. The shared form/RPC changes belong to
sibling worker thr_q8uzg6v5yw and are not part of this Explorer commit. End-to-end
New file validation must follow their integration.

Source baseline: 5b3a2e106644f798e2deefcd613cc47c9e5f322f.
Installed Folder reference revision: 498a788fda945838d83d2a17a6ee0910a0ea0748.
Final captures include the New file toolbar action. The pagination error fix and
New file adapter are covered by source checks; screenshots use static successful
RPC fixtures. No production integration or deployment is implied.
