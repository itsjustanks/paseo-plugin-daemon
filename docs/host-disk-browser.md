# Host disk browser

Open Tools → Host → Host disk browser, or use **Browse host disk** in Paseo’s
public Command Center. Choose a shortcut or enter an absolute directory path.
The browser reads names and filesystem metadata with the daemon user's normal
permissions. It never reads file contents, deletes files, elevates privileges,
or starts a volume scan automatically. The owned-policy reclaim table below inspection uses the existing
workspace cleanup service; browsing a path grants no deletion permission.

Shortcuts include the filesystem root, home, tmp, BB thread histories, BB managed
worktrees, persistent temporary files, Claude/Codex histories, and Paseo histories/worktrees when those
directories exist. Each shortcut describes its inspection-only policy. Paseo
paths use the daemon process's active `PASEO_HOME`, falling back to `~/.paseo`.
Use the canonical paths returned by shortcuts on systems where tmp/home aliases
are symlinks. Other mounted filesystems can be opened by their exact path or by
browsing the filesystem root and drilling into their mount point.

After a measurement, **Copy Gen-UI table** copies up to twelve rows with exact allocated bytes and coverage.
Paste it in a chat to render it with Generative UI.

## Listings and measurement

A listing returns up to 100 entries with allocated bytes (`stat.blocks * 512`).
Folder figures are directory metadata only until **Measure directory contents…**
is pressed. The records table has searchable Name, Type, Allocated and Coverage columns;
column headings reverse their sort direction. Search filters only the displayed
page or measurement and never triggers more IO. See the
[table support assessment](disk-table-support.md) for owned-package compatibility.

The default order is largest allocated size within the displayed
page, not the largest items in the entire directory. Switch to name order if
needed. Back restores the previous directory; Parent goes up one level.

Next page continues in filesystem enumeration order. Page offsets are bounded
at 10,000 and enumeration has a two-second soft deadline. Pages are not stable
snapshots if a directory changes. Exact directory paths remain browseable even
when the page/deadline bounds prevent reaching a particular entry. Refresh
clears old measurement evidence and reads the current metadata listing.

Measurement is an explicit asynchronous job, separate from pagination. It
measures only the first 100 root entries in filesystem order; starting one
returns the display to the first page. A directory with omitted root entries
is always partial. It does not find the volume's global largest directories.

Production bounds per job:

- One running measurement per plugin instance; only its latest result is retained.
- At most 10,000 entry visits, depth 12 below the selected directory, five seconds.
- At most 100 root branches and about 101 open directory handles.
- Root branches share turns, one child entry per branch per round. A large first
  branch cannot use the entire descendant budget before others get a turn.
- Symlinks count their own allocation and are not traversed. Other devices are
  skipped; open the mount itself to measure that filesystem explicitly.
- Hard links count once across the job, assigned to the first branch visited.

Entry visits count traversal entries, not every OS operation: canonical-path
and directory validation add metadata calls. Deadlines are soft. Cancellation
and timeout stop further traversal, but a pending filesystem call cannot be
aborted by Node's directory API. The service keeps the single-worker slot until
that operation and handle cleanup settle; a new job can be refused during that
period. No additional worker is launched as a workaround.

Complete means all listed branches finished within these limits without access,
depth or device skips. Partial/cancelled totals are lower bounds, not a complete
ranking. Rows and the overall job carry their scope/error notes; the UI shows
start time and visited count. Allocation is filesystem accounting, not guaranteed
physical consumption or reclaimable space (compression/shared extents vary).
Normal symlink paths are rejected and descendant directories revalidated, but
concurrent renames/replacements can race path-based OS calls; this browser is
not an isolation boundary against a hostile process modifying the filesystem.

## Public plugin RPC examples

Inputs below go through the normal plugin RPC API on the selected host. Substitute
an absolute canonical path returned by roots; `/tmp` is an illustrative Linux path.
There is no new native client extension or private app storage access.

```json
{"name":"daemon-link.disk-browser.roots","input":{}}
{"name":"daemon-link.disk-browser.list","input":{"path":"/tmp","offset":0}}
{"name":"daemon-link.disk-browser.list","input":{"path":"/tmp","offset":100}}
{"name":"daemon-link.disk-browser.measure","input":{"path":"/tmp"}}
{"name":"daemon-link.disk-browser.status","input":{"id":"<returned job id>"}}
{"name":"daemon-link.disk-browser.cancel","input":{"id":"<returned job id>"}}
```

`list` returns `entries`, `nextOffset`, `partial`, scope note, canonical path and
parent. `measure` returns a job immediately; poll `status` for `running`,
`complete`, `partial` or `cancelled`, sorted entries, `visited`, `startedAt` and
note. Stale IDs and concurrent start requests fail explicitly. Filesystem errors
are contained per entry where possible; inaccessible selected directories fail
the request. No content or delete RPC exists.


## Owned-policy reclaim

Open **Review host reclaim candidates** to read the cached host report. **Check eligible caches** explicitly
starts the existing bounded workspace/cache scan; no recursive scan starts merely by browsing. The reclaim table
has searchable path/owner, unshared size, policy/impact and action columns, sorts locally and pages twenty
records at a time. Selection spans pages and search results, with its count visible and a Clear selection
action.

Only complete, non-busy, unblocked workspace build-cache records with a signed provider token can be selected.
Shared caches, temporary entries, history, whole worktrees, missing paths and duplicate ownership records stay
inspect-only. Inspect opens the canonical host directory; it never grants deletion permission. Sizes subtract
known shared bytes but are not guaranteed physical space recovery.

**Review selected (dry run)** opens the existing DeleteDialog: the server refreshes ownership, Git/ignored-file
checks, identity and usage and reports what would go. Nothing is deleted during preview. Confirmation is
separate, with the existing extra acknowledgement for large plans. The cleaner rechecks again just before
quarantine/removal; changing or busy targets are skipped. The view follows the started job and reports each
deleted/skipped result, then refreshes reports/listings without starting another measurement.

No new delete RPC, shell cleanup command or filesystem-wide deletion policy is introduced. The host browser uses
the existing disk.report, disk.preview, disk.clear and disk.clear-status contracts. Root server registration
already supplies those contracts. Reclaiming histories or whole worktrees still belongs to their owning
product’s retention/lifecycle workflow; arbitrary files cannot be deleted from this table.
