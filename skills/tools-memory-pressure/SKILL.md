---
name: tools-memory-pressure
description: Diagnose RAM pressure, swapping, slow builds and heavy processes on the current Paseo host, like Ballast.
---

Call `tools_host_memory` for a read-only snapshot. It reports available bytes, swap use, page-in rate where available,
pressure signals, container limits, heavy jobs and the ten largest processes. Unknown or sampling values mean the
measurement is incomplete. Read again after a short interval if a rate or trend matters.

Report available headroom, current pressure and which task owns the largest consumers. Allocated swap alone does
not establish active paging. In a container check its own working set against its limit as well as host headroom.
Process RSS and tree RSS overlap across ancestors. Never add those rows together.

For a build, reuse the right watcher or reduce this job's parallelism. Use the tools-modal-worker skill when a
Linux job is authorized to run on Modal. For cleanup, inspect Tools → Processes, check the workspace, chat and
protected reason, and use the reviewed stop flow only for a specific approved target. Keep other chats running.
