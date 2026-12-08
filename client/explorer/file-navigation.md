# Navigate project files

Use **Edit path** to open a file or folder relative to the current project. A blank path, `.` or `./`
returns to the project root. Folder breadcrumbs open each ancestor. **Reveal active file** expands
the file’s ancestors in the tree and keeps the editor draft. On a phone it switches back to the tree.

**Show hidden files** starts on. Switching it off filters the loaded tree and search results for the
current Explorer session. Opening a hidden path explicitly makes it visible again.

Choose **Properties** on a row to see its project-relative path, kind and available size and modification
information. Folder measurements show allocated size and identify partial measurements. **Copy relative path**
in the file or folder action menu copies the path as displayed.

Path entry uses the existing project inspector. It verifies the registered root and rejects absolute paths,
parent traversal, symlinks, Git metadata and recovery directories. BB File Manager’s path bar and breadcrumbs
at revision `413d214cfeea09572450ed8dd3d116b1dd33308c` supplied the interaction reference.
