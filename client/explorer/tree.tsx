import {FileActionRow,type FileActionControls} from "./file-actions";
import { useEffect, useRef } from "react";
import { Pressable, Text, View } from "react-native";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import type { DirectoryEntry, DirectorySort } from "../../shared/project-directory";
import { projectDirectory } from "../../shared/project-browser";
import { Button, HostIcon, Meta } from "../kit";
import { ProjectRetry } from "../project-row";
import { childPath, fileIcon, formatFileSize } from "./state";

type Props = { properties?: (path: string, entry: DirectoryEntry) => void; showHidden?: boolean; actions?: FileActionControls; theme: PluginTheme; projectId: string; base: string[]; path: string; depth: number; compact?: boolean; sort?: DirectorySort; descending?: boolean;
  expanded: string[]; selected: string; active: string | null; reveal: string | null;
  toggle(path: string): void; select(path: string): void; open(path: string): void };
/** Flat, compact rows with an inline group per branch, like Folder's Explorer. */
export function ExplorerBranch(props: Props) {
  const { showHidden = true, sort = "name", descending = false, compact = false, theme, projectId, base, path, depth, expanded, selected, active, reveal, toggle, select, open } = props;
  const readDir = useRpc(projectDirectory);
  const list = useInfiniteQuery({ queryKey: [...base, "tree", path, sort, descending], initialPageParam: {offset:0,snapshot:undefined as string|undefined},
    queryFn: ({ pageParam }) => readDir({ projectId, path, offset: pageParam.offset, ...(pageParam.snapshot ? {snapshot:pageParam.snapshot}:{}), ...(sort!=="name"?{sort}:{}), ...(descending?{descending}: {}) }),
    placeholderData: previous => previous, refetchOnWindowFocus:false,
    getNextPageParam: page => page.next == null ? undefined : {offset:page.next,snapshot:page.snapshot} });
  const entries = [...new Map((list.data?.pages.flatMap(page => page.entries) ?? []).map(row => [row.name,row])).values()];
  const visibleEntries = entries.filter(entry=>showHidden||!entry.name.startsWith("."));
  const nextName = reveal && (path === "" || reveal.startsWith(path + "/"))
    ? reveal.slice(path ? path.length + 1 : 0).split("/")[0] : null;
  // A search result may be on any page. Fetch only the revealed ancestor chain.
  useEffect(() => {
    if (nextName && !entries.some(entry => entry.name === nextName) && list.hasNextPage && !list.isFetching && !list.isError && !list.isPlaceholderData)
      void list.fetchNextPage();
  }, [nextName, entries, list.hasNextPage, list.isFetching, list.isError, list.fetchNextPage]);
  if (list.isError && !list.data) return <ProjectRetry theme={theme} label={`Couldn’t load ${path || "project files"}.`} retry={() => void list.refetch()} />;
  return <View accessibilityRole="none" style={{position:"relative"}}>
    {list.isPending && <View accessibilityLabel="Loading files" accessibilityState={{busy:true}}>{[0,1,2,3].map(i=><View key={i} style={{height:compact?36:26,paddingLeft:8+depth*16,justifyContent:"center"}}><View style={{height:10,width:100+i*12,backgroundColor:theme.colors.surface2}} /></View>)}</View>}
    {!list.isPending && visibleEntries.length === 0 && <Meta theme={theme}>Empty directory</Meta>}
    {visibleEntries.map(entry => {
      const fullPath = childPath(path, entry.name), folder = entry.kind === "folder", isOpen = expanded.includes(fullPath);
      return <View key={fullPath}>
        <FileActionRow properties={props.properties ? ()=>props.properties!(fullPath,entry) : undefined} compact={compact} controls={entry.kind === "file" || folder ? props.actions : undefined} path={fullPath} folder={folder} theme={theme}><TreeItem compact={compact} theme={theme} path={fullPath} name={entry.name} depth={depth} folder={folder} expanded={isOpen}
          selected={folder ? selected === fullPath : active === fullPath} reveal={reveal === fullPath}
          kind={entry.kind} bytes={entry.bytes} measuredAt={entry.measuredAt} allocated={entry.allocated} sizePartial={entry.sizePartial} activate={() => { if (folder) { select(fullPath); toggle(fullPath); } else if (entry.kind === "file") open(fullPath); }}
          expand={() => { select(fullPath); if (!isOpen) toggle(fullPath); }} collapse={() => { select(fullPath); if (isOpen) toggle(fullPath); }} /></FileActionRow>
        {folder && isOpen && <ExplorerBranch {...props} path={fullPath} depth={depth + 1} />}
      </View>;
    })}
    {list.isFetching && <View accessibilityLabel="Updating files" accessibilityState={{busy:true}} style={{position:"absolute",top:0,left:0,right:0,height:2,backgroundColor:theme.colors.accent}} />}
    {(list.isError || list.data?.pages[0]?.partial) && <Text accessibilityLiveRegion="polite" style={{fontSize:11,paddingHorizontal:8,color:theme.colors.foregroundMuted}}>{list.isError ? "Refresh failed; showing previous files." : "Metadata incomplete · all names remain browseable"}</Text>}
    {list.isFetchNextPageError && <Meta theme={theme}>Couldn’t load more files. Try again.</Meta>}
    {list.hasNextPage && <Button theme={theme} label={list.isFetchingNextPage ? "Loading…" : `Load more in ${path || "project"}`}
      disabled={list.isFetching || list.isPlaceholderData} onPress={() => void list.fetchNextPage()} />}
  </View>;
}

function TreeItem({ compact, theme, path, name, depth, folder, expanded, selected, reveal, kind, bytes, allocated, measuredAt, sizePartial, activate, expand, collapse }: {
  compact: boolean; theme: PluginTheme; path: string; name: string; depth: number; folder: boolean; expanded: boolean;
  selected: boolean; reveal: boolean; kind: string; bytes?: number; allocated?:number; measuredAt?:string; sizePartial?:boolean; activate(): void; expand(): void; collapse(): void;
}) {
  const ref = useRef<any>(null);
  useEffect(() => { if (reveal) ref.current?.scrollIntoView?.({ block: "nearest" }); }, [reveal]);
  const enabled = folder || kind === "file";
  const web = { onKeyDown: (event: any) => {
    if (event.key === " " || event.key === "Enter") { event.preventDefault(); activate(); }
    if (folder && event.key === "ArrowRight") { event.preventDefault(); expand(); }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      if (folder && expanded) collapse();
      else {
        const parent=path.split("/").slice(0,-1).join("/");
        const nodes=Array.from(ref.current?.closest('[role="tree"]')?.querySelectorAll('[role="treeitem"]')??[]) as any[];
        (parent?nodes.find(node=>node.getAttribute("aria-label")===parent):nodes[0])?.focus?.();
      }
    }
    moveTreeFocus(event);
  } };
  return <Pressable ref={ref} {...web} role="treeitem" accessibilityLabel={path}
    accessibilityHint={!enabled ? `${kind === "link" ? "Symbolic link" : "Special file"}; unavailable in project explorer` : undefined}
    accessibilityState={{ selected, ...(folder ? { expanded } : {}), disabled: !enabled }} disabled={!enabled} onPress={activate}
    style={({ pressed }) => ({ height: compact ? 36 : 26, flexDirection: "row", alignItems: "center", gap: 6,
      paddingLeft: 8 + depth * 16, paddingRight: 8, backgroundColor: selected || pressed ? theme.colors.surface2 : "transparent" })}>
    {HostIcon && <HostIcon name={folder ? expanded ? "ChevronDown" : "ChevronRight" : "Minus"} size={12} color={folder ? theme.colors.foregroundMuted : "transparent"} />}
    {HostIcon && <HostIcon name={folder ? expanded ? "FolderOpen" : "Folder" : kind === "link" ? "Link" : fileIcon(name)} size={16} color={theme.colors.foregroundMuted} />}
    <Text numberOfLines={1} style={{ flex: 1, fontSize: 12.5, lineHeight: 18, color: enabled ? theme.colors.foreground : theme.colors.foregroundMuted }}>{name}</Text>
    {(kind === "file" || folder) && <Text accessibilityHint={measuredAt?`Allocated size measured ${measuredAt}; refresh measurement to update`:undefined} accessibilityLabel={folder ? allocated===undefined?"Folder size unknown; measure directory to inspect":`${allocated} allocated bytes${sizePartial?", partial lower bound":""}` : bytes===undefined?"File size unavailable":`${bytes} bytes`} style={{ fontSize: 11, color: theme.colors.foregroundMuted }}>{folder ? allocated===undefined?"—":`${sizePartial?"≥ ":""}${formatFileSize(allocated)} alloc` : bytes===undefined?"—":formatFileSize(bytes)}</Text>}
  </Pressable>;
}

/** Shared web arrow navigation, including the root row. Native uses accessible controls. */
export function moveTreeFocus(event: any) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const node = event.currentTarget;
  const nodes = Array.from(node?.closest('[role="tree"]')?.querySelectorAll('[role="treeitem"]') ?? []) as any[];
  const index = nodes.indexOf(node), last = nodes.length - 1;
  nodes[event.key === "Home" ? 0 : event.key === "End" ? last : Math.max(0, Math.min(last, index + (event.key === "ArrowDown" ? 1 : -1)))]?.focus();
}
