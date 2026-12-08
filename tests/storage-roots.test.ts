import {mkdtemp,mkdir,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {expect,it} from "vitest";
import {diskInspectionRoots} from "../server/disk-browser";
it("includes existing temp/history/worktree directories with explicit inspection policy, skipping files and absent roots",async()=>{
 const root=await mkdtemp(join(tmpdir(),"storage-roots-")),home=join(root,"home"),paseoHome=join(home,".paseo"),temporary=join(root,"tmp");
 try {
  for(const path of [temporary,join(home,".bb/thread-storage"),join(home,".claude/projects"),join(home,".codex/sessions"),join(paseoHome,"worktrees")])await mkdir(path,{recursive:true});
  await writeFile(join(paseoHome,"agents"),"not a directory");
  const rows=await diskInspectionRoots({home,paseoHome,temporary});
  expect(rows.map(row=>row.label)).toEqual(expect.arrayContaining(["Temporary files","BB thread histories","Claude histories","Codex histories","Paseo worktrees"]));
  expect(rows.some(row=>row.label==="Paseo histories")).toBe(false);expect(rows.every(row=>row.policy==="inspection"&&row.note.length>0)).toBe(true);
 }finally{await rm(root,{recursive:true,force:true});}
});
