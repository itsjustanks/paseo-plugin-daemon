# Managed new folders

This policy governs the explicit **New content folder** control in Machines. New content defaults to
an application-owned projects directory, or an operator-configured absolute projects root. Names are
single path components. An existing leaf, including a symlink, is never reused. A custom root must
already exist; the application-owned default root can be initialized. The displayed root is checked
again before creation so changed preferences require a new review.

Existing directories, intentional checkouts, native chat creation/attachment and worktrees are not
redirected or denied. No global workspace hook is registered. No agent is created by this flow.
If workspace registration fails or its acknowledgement is lost, the folder is preserved and the UI
instructs the operator to inspect/attach it. Retrying never deletes or silently reuses that folder.

## Host settings

Machines shows the managed root for the selected host. The default is `managed-projects` inside the
daemon’s Paseo home. To choose a different root, enter an existing absolute directory and save the preference.
Review the displayed destination before creating a folder.

## Verified hook boundary

Installed `@getpaseo/plugin` 0.11.1 declares `server.before("workspace.create", handler)`;
current docs spell this `server.addHook("workspace.create.before", handler)`. Neither declares a
project-directory creation hook. Installed server 0.20.2 was inspected at:
`@getpaseo/server/dist/server/session.js`, methods `createRequestedWorkspace`,
`handleWorkspaceCreateLocal`, and `handleProjectCreateDirectoryRequest`.

The explicit workspace request invokes the workspace hook first, then the local handler requires
an existing directory and provisions the workspace. Separately, project.create_directory invokes
createProjectDirectory, which performs mkdir and project registration without the workspace hook.
A workspace hook cannot undo or prevent that earlier mkdir/project record. Directory lookup/import
also does not go through the explicit creation hook. Denying every home/temp workspace attachment
would therefore block legitimate existing chats while leaving the original project creation route
unprotected. This module deliberately does not claim universal prevention of stray native projects.

Reference: https://paseo.sh/docs/plugins/hooks.md#workspacecreatebefore

## Checks

Fixture tests cover managed/default roots, absent custom roots, invalid names/traversal, existing
content and symlinks, preference changes, public native workspace creation, and preserving folders
on uncertain registration. Fixtures create only disposable test directories; no live project was
created, moved, archived or deleted.
