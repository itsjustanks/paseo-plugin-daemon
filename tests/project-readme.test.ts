import { mkdtemp,mkdir,writeFile,symlink,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it,expect } from "vitest";
import { findProjectReadme } from "../server/project-readme";
it("finds regular README in a large root, prefers exact, excludes links and handles absence",async()=>{
 const root=await mkdtemp(join(tmpdir(),"readme-"));
 try{
  await Promise.all(Array.from({length:1200},(_,i)=>mkdir(join(root,`folder-${i}`))));
  expect(await findProjectReadme(root)).toBeNull();
  await writeFile(join(root,"readme.md"),"fallback");expect(await findProjectReadme(root)).toBe("readme.md");
  await writeFile(join(root,"README.md"),"exact");expect(await findProjectReadme(root)).toBe("README.md");
  await rm(join(root,"README.md"));await symlink(join(root,"readme.md"),join(root,"README.md"));
  expect(await findProjectReadme(root)).toBe("readme.md");
 }finally{await rm(root,{recursive:true,force:true});}
});
