import {useEffect,useMemo,useState} from "react";
import {Pressable,Text,View} from "react-native";
import {useRpc} from "@getpaseo/plugin/client";
import {useMutation,useQuery,useQueryClient} from "@tanstack/react-query";
import {diskReport,diskClearStatus,formatSize,type DiskJob} from "../shared/disk";
import {storageReclaimRows,selectedReclaim} from "../shared/storage-reclaim";
import {compareResource,matchesResource,nextResourceSort,type ResourceSort} from "../shared/resource-table";
import {ResourceTable,ResourceHeader,ResourceCells,ResourceToolbar,type ResourceColumn} from "./resource-table";
import {DeleteDialog} from "./clear";
import {Button,useTokens} from "./ui";
const columns:ResourceColumn[]=[{id:"name",label:"Path / owner",weight:3,sortable:true},{id:"bytes",label:"Unshared size",weight:1,numeric:true,sortable:true},{id:"reason",label:"Policy / impact",weight:3,sortable:true},{id:"actions",label:"Actions",width:150}];
export function StorageReclaim({hostId,onInspect}: {hostId:string;onInspect(path:string):void}) {
 const t=useTokens(),cache=useQueryClient(),read=useRpc(diskReport),statusRpc=useRpc(diskClearStatus);
 const [open,setOpen]=useState(false),[search,setSearch]=useState(""),[page,setPage]=useState(0),[filter,setFilter]=useState("all");
 const [sort,setSort]=useState<ResourceSort<"name"|"bytes"|"reason">>({id:"bytes",direction:"desc"});
 const [jobRun,setJobRun]=useState(0);
 const [selected,select]=useState<ReadonlySet<string>>(()=>new Set()),[review,setReview]=useState<string[]|null>(null),[job,setJob]=useState<DiskJob|null>(null);
 const key=["daemon-link",hostId,"disk"] as const;
 const report=useQuery({queryKey:key,queryFn:()=>read({}),enabled:open,retry:false,refetchInterval:q=>open&&q.state.data?.scan.state==="running"?4000:false});
 const scan=useMutation({mutationFn:()=>read({scan:true}),onSuccess:next=>cache.setQueryData(key,next)});
 const status=useQuery({queryKey:["storage-clear",hostId,jobRun],queryFn:()=>statusRpc({}),enabled:job?.state==="running",retry:false,refetchInterval:job?.state==="running"?1500:false});
 useEffect(()=>{if(status.data){setJob(status.data);if(status.data.state!=="running"){void cache.invalidateQueries({queryKey:key});void cache.invalidateQueries({queryKey:[hostId,"disk-browser"]});}}},[status.data]);
 const rows=useMemo(()=>storageReclaimRows(report.data),[report.data]);
 useEffect(()=>select(previous=>new Set([...previous].filter(id=>rows.some(row=>row.id===id&&row.eligible)))),[rows]);
 const chosen=selectedReclaim(rows,selected),busy=job?.state==="running"||report.data?.scan.state==="running"||scan.isPending;
 const filtered=rows.filter(row=>(filter!=="eligible"||row.eligible)&&matchesResource(search,[row.name,row.path,row.owner,row.reason,row.cost]))
   .sort((a,b)=>compareResource(sort.id==="name"?a.name:a[sort.id],sort.id==="name"?b.name:b[sort.id],sort.direction)||a.id.localeCompare(b.id));
 const currentPage=Math.min(page,Math.max(0,Math.ceil(filtered.length/20)-1));
 return <View style={{gap:12,minWidth:0}}>
  <Button label={open?"Hide reclaim candidates":"Review host reclaim candidates"} onPress={()=>setOpen(!open)}/>
  {open&&<>
   <Text style={t.text.bodyStrong}>Owned reclaim policies</Text>
   <Text style={t.text.caption}>Only signed, eligible build-cache candidates can be selected. Temp files, histories, whole worktrees and shared caches remain inspect-only unless their owner supplies an eligible policy. A measured size is not deletion permission.</Text>
   <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
    <Button label="Check eligible caches" disabled={busy||review!==null} onPress={()=>scan.mutate()}/>
    <Button label="Refresh reclaim report" disabled={busy||report.isFetching||review!==null} onPress={()=>{void report.refetch();}}/>
    <Button label={`Review selected (dry run): ${chosen.count} · ${formatSize(chosen.bytes)}`} disabled={!chosen.count||busy||review!==null} onPress={()=>setReview(chosen.tokens)}/>
    <Button label="Clear selection" disabled={!selected.size||review!==null} onPress={()=>select(new Set())}/>
   </View>
   {report.data&&<Text style={t.text.caption}>Report: {report.data.scan.state}{report.data.scan.finishedAt?` · Checked ${new Date(report.data.scan.finishedAt).toLocaleString()}`:" · Not checked yet"}. Preview checks current ownership, use and identity again; confirmation rechecks before deletion.</Text>}
   {(report.isError||scan.isError||status.isError)&&<Text accessibilityRole="alert" style={t.text.body}>Reclaim data unavailable. Refresh the report or retry the check. No new deletion was started by this error.</Text>}
   {report.isFetching&&<Text accessibilityLiveRegion="polite" style={t.text.caption}>Reading reclaim report…</Text>}
   <ResourceToolbar theme={t.theme} label="Search reclaim candidates" search={search} onSearch={value=>{setSearch(value);setPage(0);}} filters={[{id:"all",label:"All policies"},{id:"eligible",label:"Eligible only"}]} filter={filter} onFilter={value=>{setFilter(value);setPage(0);}}/>
   <Text style={t.text.caption}>{filtered.length} candidates · {selected.size} selected across all pages.</Text>
   <ResourceTable theme={t.theme} compact={t.compact} header={compact=><ResourceHeader theme={t.theme} compact={compact} columns={columns} sort={sort} onSort={id=>setSort(previous=>nextResourceSort(previous,id as typeof sort.id))}/>}>{compact=><>
    {filtered.slice(currentPage*20,currentPage*20+20).map(row=><View key={row.id} style={{paddingVertical:12,borderBottomWidth:1,borderColor:t.color.border}}>
      <ResourceCells theme={t.theme} compact={compact} columns={columns} cells={{name:<><Text selectable style={t.text.bodyStrong}>{row.path??row.name}</Text><Text style={t.text.caption}>{row.owner}</Text></>,bytes:<Text style={t.text.body}>{row.partial?"At least ":""}{formatSize(row.bytes)}</Text>,reason:<><Text style={t.text.body}>{row.reason}</Text><Text style={t.text.caption}>{row.cost}</Text></>,actions:<View style={{gap:4}}>
       <Pressable accessibilityRole="checkbox" accessibilityLabel={`Select reclaim ${row.name}`} accessibilityState={{checked:selected.has(row.id),disabled:!row.eligible||busy||review!==null}} disabled={!row.eligible||busy||review!==null} onPress={()=>select(previous=>{const next=new Set(previous);if(next.has(row.id))next.delete(row.id);else next.add(row.id);return next;})} style={{minHeight:44,justifyContent:"center",opacity:row.eligible?1:0.55}}><Text style={t.text.body}>{row.eligible?(selected.has(row.id)?"☑ Selected":"☐ Select"):"Inspect only"}</Text></Pressable>
       {row.path&&<Button label={`Inspect ${row.name}`} onPress={()=>onInspect(row.path!)}/>}
      </View>}}/>
    </View>)}
   </>}</ResourceTable>
   {!filtered.length&&!report.isFetching&&<Text style={t.text.body}>No candidates in this report. Check eligible caches or inspect a host directory above.</Text>}
   <View style={{flexDirection:"row",gap:8}}><Button label="Previous reclaim page" disabled={currentPage===0} onPress={()=>setPage(currentPage-1)}/><Text style={t.text.caption}>Page {currentPage+1} of {Math.max(1,Math.ceil(filtered.length/20))}</Text><Button label="Next reclaim page" disabled={(currentPage+1)*20>=filtered.length} onPress={()=>setPage(currentPage+1)}/></View>
   {job&&<Text accessibilityLiveRegion="polite" style={t.text.body}>{job.state} · Reported reclaimed: {formatSize(job.freedBytes)}. {job.message}</Text>}
   {job?.results.map((result,index)=><Text key={index} style={t.text.caption}>{result.ok?"Deleted":"Skipped"}: {result.workspace} · {result.where} · {result.message}</Text>)}
  </>}
  {review&&<DeleteDialog theme={t.theme} tokens={review} open onClose={()=>setReview(null)} onStarted={next=>{select(new Set());setJobRun(previous=>previous+1);setJob(next);}}/>}
 </View>;
}
