import {expect,it} from "vitest";
import {storageReclaimRows,selectedReclaim} from "../shared/storage-reclaim";
const item=(extra:any={})=>({name:"node_modules",where:"node_modules",path:"/workspace/node_modules",bytes:100,sharedBytes:20,partial:false,safe:true,token:"signed",blocked:null,cost:"Reinstall packages",...extra});
const report=(items:any[],extra:any={})=>({workspaces:[{id:"ws",names:["Workspace"],folder:"/workspace",busy:null,items}],caches:[],...extra}) as any;
it("offers only measured, owned tokens and subtracts shared bytes",()=>{
 const rows=storageReclaimRows(report([item()]));expect(rows[0]).toMatchObject({eligible:true,bytes:80,token:"signed"});
 expect(selectedReclaim(rows,new Set([rows[0].id]))).toEqual({tokens:["signed"],bytes:80,count:1});
});
it("refuses partial, busy, unsupported, missing-path, blocked and journal-problem candidates",()=>{
 for(const row of [item({partial:true}),item({askOnly:true}),item({safe:false}),item({token:null}),item({path:undefined}),item({blocked:"in use"}),item({sharedBytes:100})])expect(storageReclaimRows(report([row]))[0].eligible).toBe(false);
 expect(storageReclaimRows({...report([item()]),journalProblem:"corrupt"})[0].eligible).toBe(false);
 const busy=report([item()]);busy.workspaces[0].busy="Agent working";expect(storageReclaimRows(busy)[0].token).toBeNull();
});
it("keeps shared caches inspection-only even with unexpected tokens, deduplicates and discards stale selection",()=>{
 const cache={id:"temp",title:"Temporary files",items:[item()]};
 expect(storageReclaimRows(report([],{caches:[cache]}))[0].eligible).toBe(false);
 const rows=storageReclaimRows(report([item(),item()]));expect(rows).toHaveLength(1);expect(rows[0].eligible).toBe(false);
 expect(selectedReclaim(rows,new Set([rows[0].id]))).toEqual({tokens:[],bytes:0,count:0});
 expect(selectedReclaim(storageReclaimRows(report([item({token:null})])),new Set(["/workspace/node_modules"])).count).toBe(0);
});
