export * from "./plugin";
import { sortDirectory } from "../../shared/project-directory";
import { useCallback } from "react";
import { useRpc as fallback } from "./plugin";
const edits = new Map<string, string>(), removed = new Set<string>(), created = new Map<string, string[]>();
const entries: Record<string, { name: string; kind: string }[]> = {
  "": [".github", "assets", "client", "server", "shared"].map(name => ({ name, kind: "folder" })).concat(["package.json", "README.md", ".gitignore"].map(name => ({ name, kind: "file" }))),
  client: ["project-files.tsx", "kit.tsx", "workspace-tree.ts"].map(name => ({ name, kind: "file" })),
  shared: [{ name: "project-browser.ts", kind: "file" }],
};
export function useRpc(contract: { name: string }) {
  const other = fallback(contract as any);
  return useCallback(async (input: any) => {
    const { path, projectId } = input;
    if (contract.name.startsWith("daemon-link.projects.") && contract.name !== "daemon-link.projects.index" && projectId !== "explorer-fixture") throw new Error("Fixture scope mismatch");
    switch (contract.name) {
      case "daemon-link.projects.index": return { projects: [{ id: "explorer-fixture", name: "Superpowers", root: "/fictional/superpowers" }] };
      case "daemon-link.projects.readme": return { path: removed.has("README.md") ? null : "README.md" };
      case "daemon-link.projects.directory": {
        if(new URLSearchParams(location.search).has("slow")) await new Promise(resolve=>setTimeout(resolve,1200));
        const rows=[...(entries[path]??[]),...(created.get(path)??[]).map(name=>({name,kind:"folder"}))]
          .filter(item=>!removed.has(path?`${path}/${item.name}`:item.name))
          .map(item=>item.kind==="file"?{...item,bytes:240}:item.name==="client"?{...item,allocated:4096,sizePartial:true,measuredAt:"2026-12-08T00:00:00Z"}:item);
        return {entries:sortDirectory(rows as any,input.sort??"name",!!input.descending),total:rows.length,next:null,snapshot:"synthetic-snapshot"};
      }
      case "daemon-link.projects.measure-directory": return {id:"synthetic-job",path:"/fictional/superpowers",startedAt:"2026-12-08T00:00:00Z",phase:input.action==="cancel"?"cancelled":"partial",entries:[],visited:10000,note:"Synthetic partial result; lower bounds"};
      case "daemon-link.projects.action-inspect": {
        if (!entries[path] && !Object.entries(entries).some(([dir,rows])=>rows.some(row=>(dir?dir+"/":"")+row.name===path))) throw Error("Fixture path does not exist");
        return {revision:"fixture",kind:entries[path] ? "folder" : "file"};
      }
      case "daemon-link.projects.relocate": {
        const parent=path.split("/").slice(0,-1).join("/"),name=path.split("/").pop(),destination=input.destination;
        const to=destination.split("/").slice(0,-1).join("/"),leaf=destination.split("/").pop();
        if((entries[to]??[]).some(item=>item.name===leaf))throw Error("A file or folder already uses the destination. Nothing was moved.");
        const item=(entries[parent]??[]).find(item=>item.name===name);if(!item)throw Error("Fixture source missing");
        entries[parent] = entries[parent].filter(sibling => sibling !== item);
        entries[to] = [...(entries[to] ?? []), { ...item, name: leaf }];
        return { path: destination };
      }
      case "daemon-link.projects.file": return { text: edits.get(path) ?? (path.endsWith(".md") ? "# Superpowers\n\nTools for your projects, files and workspaces.\n" : `// ${path}\nimport { useState } from "react";\n\nexport function Explorer() {\n  const [expanded, setExpanded] = useState(true);\n  return expanded;\n}\n`), bytes: 240, truncated: false, revision: "a".repeat(64) };
      case "daemon-link.projects.search": return { paths: Object.entries(entries).flatMap(([parent, files]) => files.filter(item => item.kind === "file").map(item => parent ? `${parent}/${item.name}` : item.name)).filter(path => path.includes(input.query)), partial: false };
      case "daemon-link.projects.create-file":
        entries[path] = [...(entries[path] ?? []), { name: input.name, kind: "file" }];
        return { path: path ? `${path}/${input.name}` : input.name };
      case "daemon-link.projects.create-folder": created.set(path, [...(created.get(path) ?? []), input.name]); return { path: path ? `${path}/${input.name}` : input.name };
      case "daemon-link.projects.change": if (input.change.kind === "save") edits.set(path, input.change.text); else removed.add(path); return { backup: ".memories-backup/fixture" };
      default: return other(input);
    }
  }, [contract.name, other]);
}
