import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { diskBrowseRoots, diskBrowseList, diskBrowseMeasure, diskBrowseStatus, diskBrowseCancel, type BrowserJob } from "../shared/disk-browser";
import { useCopy } from "./feedback";
import { diskCard } from "../shared/disk-card";
import { StorageReclaim } from "./storage-reclaim";
import { DiskRecords } from "./disk-records";
import { DetailField } from "./detail-controls";
import { Button, Section, useTokens } from "./ui";

export function DiskBrowserSection({ hostId, initiallyOpen = false }: { hostId: string; initiallyOpen?: boolean }) {
  const t = useTokens();
  const copy = useCopy();
  const [open, setOpen] = useState(initiallyOpen), [path, setPath] = useState(""), [draft, setDraft] = useState("");
  const [offset, setOffset] = useState(0);
  const [rootNote, setRootNote] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [job, setJob] = useState<BrowserJob | null>(null);
  const rootsRpc = useRpc(diskBrowseRoots), listRpc = useRpc(diskBrowseList), measureRpc = useRpc(diskBrowseMeasure), statusRpc = useRpc(diskBrowseStatus), cancelRpc = useRpc(diskBrowseCancel);
  useEffect(() => { if (initiallyOpen) setOpen(true); }, [initiallyOpen]);
  const roots = useQuery({ queryKey: [hostId, "disk-browser", "roots"], queryFn: () => rootsRpc({}), enabled: open, retry: false });
  const listing = useQuery({ queryKey: [hostId, "disk-browser", path, offset], queryFn: () => listRpc({ path, offset }), enabled: open && !!path, retry: false, staleTime: Infinity });
  const status = useQuery({ queryKey: [hostId, "disk-browser-job", job?.id], queryFn: () => statusRpc({ id: job!.id }), enabled: open && job?.phase === "running", refetchInterval: 500, retry: false });
  useEffect(() => { if (status.data) setJob(status.data); }, [status.data]);
  const start = useMutation({ mutationFn: () => measureRpc({ path }), onSuccess: result => { setOffset(0); setJob(result); } });
  const cancel = useMutation({ mutationFn: () => cancelRpc({ id: job!.id }), onSuccess: setJob });
  function navigate(next: string) { setOffset(0); if (path && next !== path) setHistory(previous => [...previous, path]); setPath(next); setDraft(next); start.reset(); }
  const measured = job?.path === path ? job : null;
  const rows = (measured && (measured.entries.length > 0 || measured.phase !== "running") ? measured.entries : listing.data?.entries) ?? [];

  return <Section title="Host disk browser">
    <Text style={t.text.caption}>Browse outside projects using this host’s normal permissions. Inspection reads metadata only, never file contents. Reclaim uses the separate owned-policy review below.</Text>
    <Button label={open ? "Hide disk browser" : "Browse host disk"} onPress={() => setOpen(!open)} />
    {open && <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{roots.data?.map(root => <Button key={root.label} label={root.label} onPress={() => {setRootNote(root.note??"");navigate(root.path);}} />)}</View>
      {!!rootNote&&<Text style={t.text.caption}>{rootNote}</Text>}
      {roots.isError && <Text style={t.text.body}>Shortcuts unavailable. Enter an absolute directory path.</Text>}
      <DetailField color={{ ...t.color, placeholder: t.color.muted }} mono label="Absolute host directory" placeholder="/path/to/directory" value={draft} onChangeText={setDraft} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button label="Back" disabled={!history.length} onPress={() => { const previous = history[history.length - 1]!; setHistory(history.slice(0, -1)); setOffset(0); setPath(previous); setDraft(previous); start.reset(); }} />
        <Button label="Browse directory" onPress={() => navigate(draft)} disabled={!draft.trim()} />
        {listing.data?.parent && <Button label="Parent directory" onPress={() => navigate(listing.data!.parent!)} />}
        <Button label="Refresh listing" disabled={!path || listing.isFetching || job?.phase === "running"} onPress={() => { setJob(null); void listing.refetch(); }} />
      </View>
      <Text selectable style={t.text.bodyStrong}>{path || "Choose a shortcut or enter a directory. Nothing is scanned automatically."}</Text>
      <Text style={t.text.caption}>Allocation figures cover this page (at most 100 entries). Use column headings to sort. Directory metadata is not a recursive total. Symlinks are listed but not followed.</Text>
      {path && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button label="Measure directory contents…" disabled={start.isPending || job?.phase === "running" || !listing.data || listing.isError} onPress={() => start.mutate()} />
        {job?.phase === "running" && <Button label="Cancel measurement" onPress={() => cancel.mutate()} />}
      </View>}
      {job?.phase === "running" && <Text style={t.text.caption}>Measurement running on {job.path}</Text>}
      <Text style={t.text.caption}>Measure is explicit: 5 seconds, 10,000 entry visits, depth 12, 100 root entries. Other filesystems are skipped; browse a mount directly to measure it. Hard links count once. These are filesystem allocation figures, not guaranteed reclaimable space.</Text>
      {listing.isFetching && <Text accessibilityLiveRegion="polite" style={t.text.caption}>Reading directory metadata…</Text>}
      {(listing.isError || start.isError || status.isError || cancel.isError) && <Text accessibilityRole="alert" style={t.text.body}>Directory or measurement unavailable. Check the path, permissions and any running measurement, then retry.</Text>}
      {status.isError && <Button label="Dismiss unavailable measurement" onPress={() => setJob(null)} />}
      {listing.data?.note && <Text style={t.text.caption}>{listing.data.note}</Text>}
      {measured && <Text accessibilityLiveRegion="polite" style={t.text.body}>{measured.phase} · Started {measured.startedAt} · {measured.visited} entry visits. {measured.note} {measured.phase !== "complete" ? "Shown totals are lower bounds, not a full directory ranking." : "Complete within this listing scope."}</Text>}
      {listing.data && !listing.isFetching && measured?.phase !== "running" && rows.length === 0 && <Text style={t.text.caption}>No entries in this listing.</Text>}
      {listing.data && <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Text style={t.text.caption}>Page starting at entry {offset + 1}</Text>
        {offset > 0 && <Button label="First page" disabled={job?.phase === "running"} onPress={() => { setJob(null); setOffset(0); }} />}
        {listing.data.nextOffset != null && <Button label="Next page" disabled={job?.phase === "running"} onPress={() => { setJob(null); setOffset(listing.data!.nextOffset!); }} />}
      </View>}
      {measured && measured.phase !== "running" && measured.entries.length > 0 &&
        <Button label="Copy Gen-UI table" onPress={() => {
          const spec = diskCard(measured.entries, measured.phase !== "complete");
          void copy("Render this measured snapshot with Generative UI.\n\n```ui\n" + spec + "\n```", "Gen-UI table copied");
        }} />}
      {measured && measured.phase !== "running" && <Text style={t.text.caption}>Gen-UI copy uses the unfiltered measured snapshot with its existing 12-row export cap. Search does not change the copy.</Text>}
      {listing.data && <DiskRecords key={`${hostId}:${path}:${offset}`} entries={rows} measurement={!!measured} partialScope={measured ? measured.phase !== "complete" : listing.data.partial} onOpen={navigate} />}

      <StorageReclaim key={hostId} hostId={hostId} onInspect={navigate}/>
    </>}
  </Section>;
}
