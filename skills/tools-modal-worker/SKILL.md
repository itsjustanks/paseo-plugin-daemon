---
name: tools-modal-worker
description: Use Modal for this build, test, typecheck or large Linux job from a Paseo chat. Stage exact inputs, run commands, return results and retire the worker.
---

1. Keep the conversation on its current host. An explicit “use Modal for this build” authorizes the worker
   for that build. For ordinary local work, run a scoped check. If a larger task would benefit from cloud
   compute, follow the user's cloud-execution policy. Creating or resuming starts billing.
2. Call `tools_modal_worker_status`. Use `tools_modal_start_worker` with `Light` (2 CPUs, 4 GiB),
   `Typecheck` (4 CPUs, 16 GiB) or `Build` (4 CPUs, 32 GiB). Reuse the same chat worker for follow-up checks.
   Record its returned name and sandbox ID. If allocation times out, check status before retrying.
   The worker also appears in Tools → Machines → Sandboxes. Use the same host and Modal profile as the chat.
3. Find the installed Tools checkout on the current daemon with `paseo plugin ls daemon-link --json`.
   Its `path` contains `scripts/modal-worker.mjs`. Set `runner` to that absolute file, and `worker` and
   `id` to the returned name and ID. The helper uses the plugin's installed Modal SDK and the host profile.
4. Prepare the exact task inputs. For a clean committed checkout use `git archive` of the intended commit.
   For dirty work, include the tracked edits, deletions and necessary reviewed untracked files in a fresh
   source archive. Check the manifest. Exclude credentials, .env files, dependency caches and unrelated files.
   Use a separate worker directory for each input revision. Upload explicitly and compare the SHA-256 digests.
5. Run the repository's documented setup and command using its required Node/package-manager versions.
   The initial worker image is Node 22 on Debian. A local filesystem, running service or native Mac tool
   requires separate setup. Example command forms:

       node "$runner" "$worker" "$id" put "$archive" /tmp/source.tar
       node "$runner" "$worker" "$id" exec /tmp -- sha256sum /tmp/source.tar
       node "$runner" "$worker" "$id" exec /tmp -- mkdir /tmp/check-1
       node "$runner" "$worker" "$id" exec /tmp/check-1 -- tar -xf /tmp/source.tar
       node "$runner" "$worker" "$id" exec /tmp/check-1 -- npm ci
       node "$runner" "$worker" "$id" exec /tmp/check-1 -- npm run build
       node "$runner" "$worker" "$id" get /tmp/check-1/report.json "$new_local_report"

   Each exec streams stdout and stderr and returns the command's exit code. Preserve needed logs and copy requested
   artifacts to fresh local files before cleanup. The get example applies when the job produces that report.
6. Report the source revision or digest, command, exit status and artifacts. At completion call
   `tools_modal_remove_worker` with the verified sandbox ID and check that status reports no saved worker.
   If a command's outcome is unknown, inspect the same worker and recover output first. An interrupted
   transfer or a timed-out command is not a pass. If export fails, retain and identify the worker for recovery.
