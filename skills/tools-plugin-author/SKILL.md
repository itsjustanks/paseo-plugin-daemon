---
name: tools-plugin-author
description: Add a native screen, command or usage source to the installed Superpowers plugin for Paseo.
---

Read the root contributor guide and the installed Paseo plugin SDK types first.
Check whether an existing Tools page already handles the job.

Register agent or workspace commands in the client entry point. Use native panels
for chat-specific information and the existing Tools sidebar for settings and
host-wide workflows. Keep daemon APIs in the server entry point and validate
both sides of each RPC. Feature-detect APIs newer than the minimum supported SDK.

Add a regression test covering the user’s entry point and failure case. Run the
repo's typecheck, scoped tests and compatibility checks. Verify the installed
bundle in Paseo. Include a rollback revision and preserve chat and account state.
