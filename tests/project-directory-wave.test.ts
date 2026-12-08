import { mkdtemp, mkdir, writeFile, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, expect, it, vi } from "vitest";
import { listDirectory, measureProjectDirectory } from "../server/project-browser";
import { sortDirectory } from "../shared/project-directory";
const metadata = vi.hoisted(()=>({deny:false,calls:0}));
vi.mock("node:fs/promises", async importOriginal => {
 const actual = await importOriginal<typeof import("node:fs/promises")>();
 return {...actual,lstat:(...args:any[])=>{metadata.calls++;return metadata.deny && String(args[0]).endsWith("/denied") ? Promise.reject(Object.assign(new Error("unavailable"),{code:"EACCES"})) : (actual.lstat as any)(...args);}};
});
let roots:string[]=[];
async function root(){const path=await mkdtemp(join(tmpdir(),"project-wave-"));roots.push(path);return path;}
afterEach(async()=>{metadata.deny=false;metadata.calls=0;vi.restoreAllMocks();for(const path of roots)await rm(path,{recursive:true,force:true});roots=[];});
it("sorts folders first across stable pages, with global size order and snapshot scope",async()=>{
 const path=await root();await mkdir(join(path,"folder"));
 await Promise.all(Array.from({length:105},(_,i)=>writeFile(join(path,`f${String(i).padStart(3,"0")}`),Buffer.alloc(i))));
 const first=await listDirectory(path,"",0,{sort:"size",descending:true});
 expect(first.entries[0].kind).toBe("folder");expect(first.entries[1].bytes).toBe(104);
 await writeFile(join(path,"later"),Buffer.alloc(500));
 const second=await listDirectory(path,"",100,{sort:"size",descending:true,snapshot:first.snapshot});
 const all=[...first.entries,...second.entries];expect(all).toHaveLength(106);expect(new Set(all.map(row=>row.name)).size).toBe(106);
 expect(all.at(-1)?.bytes).toBe(0);expect(all.some(row=>row.name==="later")).toBe(false);
 await expect(listDirectory(path,"",100,{sort:"name",snapshot:first.snapshot})).rejects.toThrow("sorting changed");
});
it("keeps unknown sizes last in both directions and metadata tie breaks deterministic",()=>{
 const entries:any[]=[{name:"z",kind:"folder"},{name:"b",kind:"file",bytes:2,modified:1},{name:"a",kind:"file",bytes:2,modified:3},{name:"unknown",kind:"file"}];
 expect(sortDirectory(entries,"size",true).map(e=>e.name)).toEqual(["z","a","b","unknown"]);
 expect(sortDirectory(entries,"modified",true).map(e=>e.name)).toEqual(["z","a","b","unknown"]);
});
it("reports a bounded partial directory snapshot without inventing a total",async()=>{
 const path=await root();await writeFile(join(path,"file"),"x");
 vi.spyOn(Date,"now").mockReturnValueOnce(0).mockReturnValue(2500);
 const listing=await listDirectory(path,"",0,{sort:"size"});expect(listing.partial).toBe(true);expect(listing.entries.map(e=>e.name)).toEqual(["file"]);
});
it("measures only on request, never follows outside links, and enforces project/job ownership",async()=>{
 const path=await root(),outside=await root();await mkdir(join(path,"folder"));await writeFile(join(path,"folder","file"),Buffer.alloc(5000));
 await writeFile(join(outside,"external"),Buffer.alloc(100000));await symlink(outside,join(path,"escape"));
 const before=await listDirectory(path,"",0);expect(before.entries.find(e=>e.name==="folder")?.allocated).toBeUndefined();
 await expect(measureProjectDirectory(path,"escape","start")).rejects.toThrow();
 let job=await measureProjectDirectory(path,"","start");
 for(let i=0;i<50&&job.phase==="running";i++){await new Promise(r=>setTimeout(r,5));job=await measureProjectDirectory(path,"","status",job.id);}
 expect(job.phase).toBe("complete");
 const after=await listDirectory(path,"",0);expect(after.entries.find(e=>e.name==="folder")?.allocated).toBeGreaterThan(0);
 expect(after.entries.find(e=>e.name==="folder")?.sizePartial).toBe(false);
 await expect(measureProjectDirectory(outside,"","status",job.id)).rejects.toThrow();
 let cancel=await measureProjectDirectory(path,"","start");cancel=await measureProjectDirectory(path,"","cancel",cancel.id);
 expect(["cancelled","complete"]).toContain(cancel.phase);
 if(cancel.phase==="cancelled"){const listing=await listDirectory(path,"",0);expect(listing.entries.filter(e=>e.allocated!==undefined).every(e=>e.sizePartial)).toBe(true);}
});
it("leaves unreadable metadata unknown and marks the page partial",async()=>{
 const path=await root();await writeFile(join(path,"denied"),"test");
 metadata.deny=true;
 const result=await listDirectory(path,"",0);expect(result.partial).toBe(true);
 expect(result.entries[0]).toMatchObject({name:"denied",kind:"file"});expect(result.entries[0].bytes).toBeUndefined();
});

it("keeps entries beyond the metadata budget reachable and stats only the name page",async()=>{
 const path=await root();
 for(let batch=0;batch<11;batch++)await Promise.all(Array.from({length:100},(_,i)=>writeFile(join(path,`file-${String(batch*100+i).padStart(4,"0")}`),"x")));
 metadata.calls=0;
 const first=await listDirectory(path,"",0);
 expect(first.total).toBe(1100);expect(first.partial).toBe(false);expect(metadata.calls).toBe(100);
 const tail=await listDirectory(path,"",1000,{snapshot:first.snapshot});
 expect(tail.entries.some(row=>row.name==="file-1099")).toBe(true);expect(metadata.calls).toBe(200);
 const sizes=await listDirectory(path,"",0,{sort:"size"});expect(sizes.total).toBe(1100);expect(sizes.partial).toBe(true);
 const last=await listDirectory(path,"",1000,{sort:"size",snapshot:sizes.snapshot});
 expect(last.entries.some(row=>row.name==="file-1099")).toBe(true);expect(last.entries.every(row=>row.bytes===undefined)).toBe(true);
});
