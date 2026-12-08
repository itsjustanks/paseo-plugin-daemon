import type { DiskReport, ClearItem } from "./disk";
export type StorageReclaimRow = { id:string; owner:string; path:string|null; name:string; bytes:number; eligible:boolean; token:string|null; reason:string; cost:string; partial:boolean };
/** Only a provider-minted candidate can reach the existing guarded clear flow. */
export function storageReclaimRows(report?: DiskReport): StorageReclaimRow[] {
  const rows=new Map<string,StorageReclaimRow>();
  const add=(item:ClearItem,owner:string,busy:string|null,provider:boolean,id:string)=>{
    const token=provider && item.safe && !item.askOnly && !item.partial && !busy && !item.blocked && !report?.journalProblem && item.path && item.token ? item.token : null;
    const bytes=Math.max(0,item.bytes-item.sharedBytes);
    const row:StorageReclaimRow={id:item.path??id,owner,path:item.path??null,name:item.where,bytes,eligible:!!token && bytes>0,token:bytes>0?token:null,
      reason:report?.journalProblem ? "Interrupted reclaim records need review." : busy || item.blocked || (item.partial ? "Partial measurement; inspect only." : token && bytes>0 ? "Owned policy candidate; fresh preview required." : "No eligible owned policy candidate; inspect only."),cost:item.cost,partial:item.partial};
    const previous=rows.get(row.id);
    if(previous){
      // Conflicting/duplicate records cannot authorize an extra effect or double-count bytes.
      rows.set(row.id,{...previous,eligible:false,token:null,reason:"Duplicate ownership records; inspect only."});
    }else rows.set(row.id,row);
  };
  for(const workspace of report?.workspaces??[])for(const item of workspace.items)add(item,workspace.names[0]??workspace.folder,workspace.busy,true,`${workspace.id}:${item.where}`);
  for(const group of report?.caches??[])for(const item of group.items)add(item,group.title,null,false,`${group.id}:${item.where}`);
  return [...rows.values()].sort((a,b)=>b.bytes-a.bytes||a.id.localeCompare(b.id));
}
export function selectedReclaim(rows:readonly StorageReclaimRow[],selected:ReadonlySet<string>) {
  const eligible=rows.filter(row=>row.eligible && row.token && selected.has(row.id));
  return {tokens:eligible.map(row=>row.token!),bytes:eligible.reduce((sum,row)=>sum+row.bytes,0),count:eligible.length};
}
