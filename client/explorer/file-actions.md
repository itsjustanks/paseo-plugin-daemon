# Project file/folder actions

Base `d898162`. Product code uses original project-relative RPCs because the installed 0.11.1 and deployed
0.20.2 public Paseo client APIs expose file preview/panels but no safe rename/move service. Optional “Browse
in Paseo” stays independent; actions keep file work in this Explorer.

Parent integration:

1. Register `registerProjectFileActions(server)` from `server/project-file-actions` once in server entry. It
   resolves the selected registered project fresh via the public projects API and requires exact expected
   root. No index/routing edits made by this worker.
2. `ExplorerBranch` accepts optional `actions: FileActionControls`. Wrap file/folder TreeItem/TreeRow in
   `FileActionRow` and propagate actions recursively. No actions for roots, symlinks or special files.
   Preserve tree worker layout/sorting. Right-click/F2/context-menu key/Shift-F10 and the explicit ellipsis
   all open the same Sheet; touch ellipsis supports press/long-press. Drag only sets scoped internal data and
   drops onto an existing directory open the same confirmation form. It never mutates immediately on drop.
3. ProjectFiles calls `useProjectFileActions`, mounts `FileActionDialog`, passes controls to branches, remaps
   tabs/active/selection/expanded paths on success and invalidates only its host/project/root query prefix.
   Stable editor keys survive path changes; the editor receives its new path without throwing away clean local
   state. Failures retain all paths and drafts. Existing dirty/saving affected editors must be saved or closed
   before relocation. Closed stale status entries do not block moves.
4. Merge the narrow `ExplorerEditor disabled?: boolean` prop with Markdown worker. TextInput and direct
   save/delete submission are blocked while any relocation is pending; buttons are disabled. ProjectFiles
   passes actions.controls.pending. Do not weaken server revisions or discard draft state. Dialog buttons keep
   44-point touch targets. Phone row actions are 44 points wide and 36 high to retain the agreed 36-point
   Folder row pitch without overlapping adjacent rows.
5. Tree wrapper changes DOM ancestry: ArrowLeft now locates its parent treeitem by exact path rather than a
   brittle parentElement chain. Preserve that with tree worker's keyboard navigation.

Safety and limits:

- Rename and move use one destination path. Parents must already exist; no copy, delete, overwrite, root move,
  cross-project or cross-host operation exists. `.git` and `.memories-backup` are excluded in every component,
  case insensitive. Registered nested project roots and moves into them are excluded too.
- Inspect yields a stat revision; mutations reject stale revisions and serialize actions within a project.
  Native calls recheck source device/inode and walk directory FDs with O_NOFOLLOW/O_DIRECTORY. Atomic
  exclusive rename protects against other writers creating a destination between check and rename, including
  empty directories/dangling symlinks.
- Linux uses libc renameat2(..., RENAME_NOREPLACE=1); Darwin uses renameatx_np(..., RENAME_EXCL=4). Both
  execute fixed original Python code via execFile, no shell interpolation. Python3/libc/OS primitive absence
  fails closed. Cross-filesystem rename is refused; no copy/delete fallback. Case-only renames on a
  case-insensitive volume may conflict and are refused rather than overwriting.
- macOS SDK header verified on enrolled mini:
  `/Applications/Xcode.app/Contents/Developer/Platforms/MacOSX.platform/Developer/SDKs/MacOSX.sdk/usr/include/sys/stdio.h`
  declares `RENAME_EXCL 0x00000004` and `renameatx_np(int,const char*,int,const char*,unsigned int)` available
  since macOS 10.12. Python is `/opt/homebrew/bin/python3` there.
- Filesystem containment follows this project's realpath/equal-requested policy and additionally anchors the
  final operation to FDs. An unrelated process able to replace/move the registered root itself remains outside
  this plugin's locking contract. No real project changes or live settings were used for validation.

Receipts live outside checkout in sibling `../actions-proof`: native-test.py, linux-native.json,
darwin-native.json, Vitest JSON/log, static fixture/capture artifacts. Linux and macOS native fixtures both
passed successful file/folder moves, atomic destination collisions preserving both sides, stale-source refusal
and symlink-parent refusal. Fixtures use owner-only temporary directories and clean only their own synthetic
files. Guarded targeted suite passed 30 tests and the main TypeScript check passed. Parent should retain final
receipts from the combined revision. Tests cover registered scope, protected paths, source revision,
descendant prevention, conflicts, draft blocking, tab/state remapping, refresh and scope-bound drag
alternatives.

A static synthetic fixture of the actual React Native Web components was bundled with host-build and rendered
in mini Ego Space 128 without starting another preview server. Screenshot rename-dialog.png was visually
inspected; renamed.png records README.md → NOTES.md with query refresh. The capture is synthetic and does not
prove production RPC registration.

React Native Web filters drag props on View. FileActionRow therefore renders a standard React div only on web
and a native View on phones. Browser DOM verification checks draggable=true, dispatches real DragEvents
carrying DataTransfer, and verifies drop opens the shared confirmation with a project-relative destination
while the source stays unchanged.
