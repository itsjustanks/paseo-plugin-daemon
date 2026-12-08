# Project Explorer host sweep

Projects now uses the available screen width instead of the shared 980px content
measure. The inline Explorer remains the default on every client. Its 280px tree
stays beside the editor on desktop and returns with Back on mobile.

Directory RPC entries include optional byte sizes for regular files. Metadata is
read with lstat only for the returned page (at most 100 entries), without opening
file content or following symbolic links. Older servers/clients can omit/ignore
this optional field. Folder sizes are not guessed or recursively measured.

Creation uses the existing registered projectCreateFile/projectCreateFolder RPCs.
Both reject absolute parents, traversal, linked parents, multi-segment leaf names,
collisions, Git metadata and recovery directories. Existing concurrency tests
verify exclusive file creation, and scoped fixtures verify no outside-directory
writes for rejected paths. Revision-checked editing/deletion remains unchanged.

## Public native navigation

The host sweep reference documents useWorkspaceLayout and the built-in
paseo/files panel at placement explorer with relative reveal paths. If the host
exports that public hook, a registered workspace exactly matching the project
root and navigation are present, Browse in Paseo opens that tree, shows the
Explorer, then navigates to the same workspace. It never creates a workspace or
changes global preferences. Older hosts keep the inline tree without this action.

The installed compiler SDK is @getpaseo/plugin 0.11.1, before this API. The module
uses a narrow feature-detected public export adapter; no private host module or
DOM anchor bridge. Existing Open in Paseo uses the provided public layout callback
to open an absolute file path. Native route calls are covered with a mock of the
public layout contract, not claimed as a live daemon test.

No additional server registration is needed: registerProjects already registers
both creation handlers and the extended directory response. Parent release should
retain those registrations. No manifest version bump is required for the optional
native route; requiring it would require the introducing runtime release.

## Folder parity and retirement

| Capability | Project Explorer | Retirement consequence |
| --- | --- | --- |
| Rooted inline tree, tabs, search reveal, byte sizes | Available | Core project browsing covered |
| Create, preview, edit and delete | Root and revision checks | Core project file work covered |
| Native file tree/editor | Host route or inline fallback | Verify route on each host |
| Desktop mounts and OS shell integration | Folder only | Keep Folder for these users |
| Cross-host transfers, upload/download and OS clipboard | Folder only | Keep Folder for these users |
| Compare, rename/move, trash browsing/restore | Folder only | Do not claim complete replacement |
| Rich native syntax editing | Native editor or inline plain text | Depends on host support |

Recommendation: do not disable or retire Folder globally. The default Projects
workflow no longer launches Folder; standalone Folder remains a specialist tool.
No live plugin settings were changed. Folder's MIT notice remains in FOLDER-LICENSE.
