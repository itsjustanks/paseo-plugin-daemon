import { expect, it } from "vitest";
import {mkdtemp,mkdir,writeFile,symlink,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {navigationPath,hiddenPath} from "../client/explorer/path-navigation-state";
import {inspectProjectAction} from "../server/project-file-actions";
it("accepts only project-relative navigation with explicit root spellings",()=>{
 expect(navigationPath(" ./src/file.ts ")).toBe("src/file.ts");
 for(const p of ["",".","./"])expect(navigationPath(p)).toBe("");
 for(const p of ["/etc/passwd","../file","src/../file","~/secret","C:/file","https://host/file","src\\file",".git/config",".memories-backup/file","bad\0file"])expect(()=>navigationPath(p)).toThrow();
 expect(hiddenPath("src/.env")).toBe(true);expect(hiddenPath("src/file.ts")).toBe(false);
});
it("uses the existing inspect guard for real files, folders and rejected outside links",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"file-navigation-"));
 try{const root=join(dir,"project");await mkdir(root);await mkdir(join(root,"src"));await writeFile(join(root,"src/file.txt"),"synthetic");await writeFile(join(dir,"outside.txt"),"outside");await symlink(join(dir,"outside.txt"),join(root,"linked"));
 expect((await inspectProjectAction(root,navigationPath("src/file.txt"))).kind).toBe("file");
 expect((await inspectProjectAction(root,navigationPath("src"))).kind).toBe("folder");
 for(const path of ["linked","missing","../outside.txt",join(dir,"outside.txt")])await expect(inspectProjectAction(root,path)).rejects.toThrow();
 }finally{await rm(dir,{recursive:true,force:true});}
});
