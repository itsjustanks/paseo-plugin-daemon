---
name: tools-disk-review
description: Investigate disk pressure with Tools Disk browser, compare volumes, and review Git worktree ownership before suggesting cleanup.
---

1. Identify the daemon host, filesystem and available bytes. A temporary directory may be on a different volume. Read the host's existing storage report where available.
2. Open Disk browser in Command Center. Start at Home, temporary files, thread storage or a known checkout. Directory listings show immediate metadata. Request a measurement for the chosen folder and read its coverage. A partial measurement is a lower bound. Never sum overlapping parents and children.
3. For large worktrees, check the registered path, branch, untracked and ignored files that could matter, in-progress Git operations, ancestry against the intended upstream, process working directories, and open Paseo or BB chat ownership. An archived or idle thread by itself does not establish that its files can be removed.
4. Report measured sizes, likely causes, protections, and which worktrees qualify for review. A reported size may include shared blocks. Obtain approval for a specific removal list and verify actual available bytes afterwards. Use Generative UI to compare directories on the same filesystem and label partial rows.
