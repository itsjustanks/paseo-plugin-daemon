# Renaming and moving project files

Open a project in **Projects → Files**. Right-click a file or folder, press F2 while its row has focus,
or tap its actions button. Choose **Rename** for a new name in the same directory. Choose **Move** and
enter a path relative to the project, including the new name. On the web you can also drag the row onto
an existing directory. Review the destination and confirm. Open tabs follow the new path.

Save any drafts in the affected file or folder before moving it. A name collision leaves both files in
place. The action requires an existing destination directory on the same filesystem. Registered project
and workspace roots, Git metadata, recovery folders, and symlinks are protected.

The host needs Python 3 and an atomic exclusive rename primitive. The plugin uses Linux
`renameat2(RENAME_NOREPLACE)` or macOS `renameatx_np(RENAME_EXCL)` with directory file descriptors.
The web tree uses a DOM drag target because React Native Web filters drag events on its View component.
