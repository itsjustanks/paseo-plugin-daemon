import {mkdtemp,mkdir,readFile,readdir,rm,symlink,writeFile,lstat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {afterEach,expect,it} from "vitest";
import {createProjectFile,createProjectFolder,registerProjects} from "../server/project-browser";
import {projectCreateFile,projectCreateFolder} from "../shared/project-browser";
const roots:string[]=[];
async function temporary(){const root=await mkdtemp(join(tmpdir(),"create-project-file-"));roots.push(root);return root;}
afterEach(async()=>{for(const root of roots.splice(0))await rm(root,{recursive:true,force:true});});
it("creates empty regular files at the root and selected existing subdirectory",async()=>{
 const root=await temporary();await mkdir(join(root,"src"));
 expect(await createProjectFile(root,"","  notes.md  ")).toEqual({path:"notes.md"});
 expect(await createProjectFile(root,"src","index.ts")).toEqual({path:"src/index.ts"});
 expect(await readFile(join(root,"notes.md"),"utf8")).toBe("");expect((await lstat(join(root,"src/index.ts"))).isFile()).toBe(true);
 expect(projectCreateFile.input.parse({projectId:"p",path:"src",name:" x "})).toEqual(projectCreateFolder.input.parse({projectId:"p",path:"src",name:" x "}));
});
it("never overwrites collisions including regular files, folders and dangling/internal/external symlinks",async()=>{
 const root=await temporary(),outside=await temporary();await writeFile(join(root,"keep"),"keep");await mkdir(join(root,"folder"));await writeFile(join(outside,"target"),"outside");
 await symlink(join(root,"keep"),join(root,"internal"));await symlink(join(outside,"target"),join(root,"external"));await symlink(join(outside,"missing"),join(root,"dangling"));
 for(const name of ["keep","folder","internal","external","dangling"])await expect(createProjectFile(root,"",name)).rejects.toThrow("already uses");
 expect(await readFile(join(root,"keep"),"utf8")).toBe("keep");expect(await readFile(join(outside,"target"),"utf8")).toBe("outside");
 expect(await readdir(outside)).toEqual(["target"]);
});
it("shares contained real-parent and leaf checks with folders",async()=>{
 const root=await temporary(),outside=await temporary();await mkdir(join(root,"src"));await writeFile(join(root,"regular"),"");
 await symlink(outside,join(root,"escape"));await symlink(join(root,"src"),join(root,"alias"));
 for(const create of [createProjectFile,createProjectFolder]){
  for(const name of [""," ",".","..","one/two","one\\two","bad\0name","bad\nname","é".repeat(128)])await expect(create(root,"",name)).rejects.toThrow();
  for(const parent of ["../",outside,"escape","alias","missing","regular"])await expect(create(root,parent,"new")).rejects.toThrow();
 }
 expect(await readdir(outside)).toEqual([]);
});
it("allows one winner for concurrent file requests and competing file/folder requests",async()=>{
 const root=await temporary();
 const results=await Promise.allSettled(Array.from({length:12},()=>createProjectFile(root,"","same")));
 expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);expect(results.filter(r=>r.status==="rejected")).toHaveLength(11);
 const mixed=await Promise.allSettled([createProjectFile(root,"","mixed"),createProjectFolder(root,"","mixed")]);expect(mixed.filter(r=>r.status==="fulfilled")).toHaveLength(1);
 expect(await readFile(join(root,"same"),"utf8")).toBe("");
});
it("registers the public RPC and resolves only the requested registered project",async()=>{
 const first=await temporary(),second=await temporary();await mkdir(join(second,"sub"));
 const handlers=new Map<string,Function>();registerProjects({handle:(contract:any,handler:Function)=>handlers.set(contract.name,handler)} as any);
 const handler=handlers.get(projectCreateFile.name)!;expect(handler).toBeTypeOf("function");
 const context={paseo:{projects:{list:async()=>({projects:[{projectId:"first",projectRootPath:first},{projectId:"second",projectRootPath:second}]})}}};
 expect(await handler({projectId:"second",path:"sub",name:"new.txt"},context)).toEqual({path:"sub/new.txt"});
 expect(await readdir(first)).toEqual([]);expect(await readFile(join(second,"sub/new.txt"),"utf8")).toBe("");
 await expect(handler({projectId:"missing",path:"",name:"nope"},context)).rejects.toThrow("unavailable");
 expect(await readdir(first)).toEqual([]);
});

it("blocks creation in Git metadata and recovery paths without side effects", async () => {
 const root = await temporary();
 await mkdir(join(root,".git")); await mkdir(join(root,".memories-backup"));
 for (const create of [createProjectFile, createProjectFolder]) {
   for (const parent of [".git", ".memories-backup"])
     await expect(create(root,parent,"payload")).rejects.toThrow("metadata");
   for (const name of [".GIT", ".MEMORIES-BACKUP"])
     await expect(create(root,"",name)).rejects.toThrow("metadata");
 }
 expect(await readdir(join(root,".git"))).toEqual([]);
 expect(await readdir(join(root,".memories-backup"))).toEqual([]);
});
