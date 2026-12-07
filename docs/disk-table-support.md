# Host disk records table

The Host disk browser now shows Name, Type, Allocated and Coverage columns.
Press a column heading to sort, then press it again to reverse direction.
Allocation sorts use raw byte counts; unavailable allocations remain last in
both directions. Search names, paths, types, notes or coverage labels within
the current page or measured snapshot. The visible record count describes that
local filter. Clear search to restore all records on the page.

Directory rows retain their normal Open action; files, links and unavailable
entries cannot be opened. On narrow panels and phones, the same records stack
into labelled fields with 44-point sort/action targets. Changing directory or
page resets the table's search and sort. Filtering/sorting sends no RPC and does
not read or measure anything else. Pagination and recursive measurement keep
all existing bounds and read-only behavior.

Metadata-only folders, running measurements, partial lower bounds and unavailable
records have distinct coverage labels. The page and job notes remain above the
table. Copy Gen-UI table still exports the original measured snapshot, not the
filtered view, with its existing 12-row cap and partial-scope labeling.

The record table uses React Native and the public Paseo surface API. Search and sorting work locally on the current result set. File metadata stays on the connected host and its clients.

## Verification and limits

- Actual upstream compilers pinned by scripts/verify-compatibility.mjs compile
  both plugin entries on Paseo 0.11.1 and 0.11.2. Their client evaluation uses only
  the standard host runtime modules.
- Project typecheck covers both TypeScript configurations.
- Scoped regressions cover raw numeric sorting, unavailable-value placement,
  non-mutating filtering, partial/running coverage, compact field labels,
  original-path navigation, paging and GenUI copy retaining filtered-out records.
- The Mac mini Ego browser exercised the actual disk panel in a synthetic Vite
  fixture at desktop and 390px widths: measure, filter, drill down, Back,
  keyboard sorting and no phone horizontal overflow. Fixture RPCs touch no disk.
- Physical iOS/Android and live daemon acceptance remain untested. The synthetic
  fixture verifies UI behavior, with synthetic filesystem metadata.

![Desktop disk table](disk-table/desktop.png)
![Phone disk records](disk-table/phone.png)
