import {mkdtemp,mkdir,readFile,writeFile,symlink,rm,lstat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {afterEach,expect,it} from "vitest";
import {inspectProjectAction,relocateProjectPath,registerProjectFileActions} from "../server/project-file-actions";
import {projectRelocate} from "../shared/project-file-actions";
import {actionBlocked,relocateExplorer,readDrop,dragSource} from "../client/explorer/file-actions-state";
const roots:string[]=[];
async function fixture(){const root=await mkdtemp(join(tmpdir(),"actions-test-"));roots.push(root);await mkdir(join(root,"src"));await mkdir(join(root,"dest"));await writeFile(join(root,"src/a"),"original");return root;}
afterEach(async()=>{for(const root of roots.splice(0))await rm(root,{recursive:true,force:true});});
it("renames regular files and moves populated folders without changing contents",async()=>{
 const root=await fixture(),first=await inspectProjectAction(root,"src/a");
 expect(await relocateProjectPath(root,"src/a","src/renamed",first.revision)).toEqual({path:"src/renamed"});
 const folder=await inspectProjectAction(root,"src");await relocateProjectPath(root,"src","dest/moved",folder.revision);
 expect(await readFile(join(root,"dest/moved/renamed"),"utf8")).toBe("original");
});
it("refuses existing files, folders, dangling links, stale revisions and protected paths",async()=>{
 const root=await fixture(),outside=await fixture(),source=await inspectProjectAction(root,"src/a");
 await writeFile(join(root,"dest/a"),"keep");await symlink(join(outside,"missing"),join(root,"dest/dangling"));await symlink(join(outside,"src"),join(root,"alias"));
 for(const dest of ["dest/a","dest","dest/dangling"])await expect(relocateProjectPath(root,"src/a",dest,source.revision)).rejects.toThrow("already uses");
 for(const dest of [".git/x",".MEMORIES-BACKUP/x","../x","/x","dest/../x","src/a/child","src/a"])await expect(relocateProjectPath(root,"src/a",dest,source.revision)).rejects.toThrow();
 await expect(relocateProjectPath(root,"src/a","alias/new",source.revision)).rejects.toThrow();
 await writeFile(join(root,"src/a"),"edited");await expect(relocateProjectPath(root,"src/a","dest/new",source.revision)).rejects.toThrow("source changed");
 expect(await readFile(join(root,"dest/a"),"utf8")).toBe("keep");expect(await readFile(join(root,"src/a"),"utf8")).toBe("edited");
 await expect(inspectProjectAction(root,"")).rejects.toThrow();await expect(inspectProjectAction(root,"alias")).rejects.toThrow();
});
it("never moves a parent into itself and refuses concurrent conflicting actions",async()=>{
 const root=await fixture(),source=await inspectProjectAction(root,"src");
 await expect(relocateProjectPath(root,"src","src/child",source.revision)).rejects.toThrow();
 const results=await Promise.allSettled([relocateProjectPath(root,"src","dest/one",source.revision),relocateProjectPath(root,"src","dest/two",source.revision)]);
 expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);expect((await lstat(join(root,"dest/one"))).isDirectory()).toBe(true);
});
it("binds mutations to exact registered root and rejects nested registered project roots",async()=>{
 const root=await fixture(),handlers=new Map();registerProjectFileActions({handle:(c:any,h:any)=>handlers.set(c.name,h)} as any);
 const projects=[{projectId:"p",projectRootPath:root},{projectId:"nested",projectRootPath:join(root,"src")}];
 const ctx={paseo:{projects:{list:async()=>({projects})}}},run=handlers.get(projectRelocate.name),input={projectId:"p",root,path:"src",destination:"dest/new",expected:"stale"};
 await expect(run(input,ctx)).rejects.toThrow("Registered project roots");await expect(run({...input,root:root+"-other"},ctx)).rejects.toThrow("registered project changed");
 await expect(run({...input,path:"dest",destination:"src/new"},ctx)).rejects.toThrow("Registered project roots");
});
it("remaps open tabs, selection and expanded descendants; blocks drafts and isolates drag scopes",()=>{
 const state={tabs:["src/a","other"],active:"src/a",selected:"src",expanded:["","src","src/deep"]};
 expect(relocateExplorer(state,"src","dest/new")).toMatchObject({tabs:["dest/new/a","other"],active:"dest/new/a",selected:"dest/new",expanded:["","dest/new","dest/new/deep","dest"]});
 expect(actionBlocked({"src/a":{dirty:true,busy:false}},"src")).toBe(true);expect(actionBlocked({"other":{dirty:true,busy:true}},"src")).toBe(false);
 let data="";const event={dataTransfer:{setData:(_:string,s:string)=>{data=s;},getData:()=>data}};
 dragSource(event,"host/project/root","src/a");expect(readDrop(event,"host/project/root","dest")).toEqual({path:"src/a",destination:"dest/a"});
 expect(readDrop(event,"other-host","dest")).toBe(null);dragSource(event,"scope","src");expect(readDrop(event,"scope","src/deep")).toBe(null);
});

it("preserves a live workspace inside a moving folder, including later registry pages", async () => {
 const root = await fixture();
 await mkdir(join(root, "src", "active"));
 const handlers = new Map();
 registerProjectFileActions({handle: (c: any, h: any) => handlers.set(c.name, h)} as any);
 const paseo = {
   projects: {list: async () => ({projects: [{projectId: "p", projectRootPath: root}]})},
   workspaces: {list: async ({page}: any) => page.cursor
     ? {entries: [{workspaceDirectory: join(root, "src", "active")}], pageInfo: {hasMore: false}}
     : {entries: [], pageInfo: {hasMore: true, nextCursor: "second"}}}
 };
 const {revision} = await inspectProjectAction(root, "src");
 await expect(handlers.get(projectRelocate.name)({
   projectId: "p", root, path: "src", destination: "dest/moved", expected: revision,
 }, {paseo})).rejects.toThrow("registered workspace");
 expect((await lstat(join(root, "src", "active"))).isDirectory()).toBe(true);
});
