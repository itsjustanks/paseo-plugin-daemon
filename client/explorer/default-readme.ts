import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import { projectDirectory } from "../../shared/project-browser";
import { openFile, type ExplorerState } from "./state";
export function rootReadme(entries: {name:string;kind:string}[]) {
  const files=entries.filter(e=>e.kind === "file");
  return files.find(e=>e.name === "README.md")?.name ?? files.filter(e=>e.name.toLowerCase()==="readme.md").map(e=>e.name).sort()[0] ?? null;
}
export function defaultReadmeState(current: ExplorerState, original: ExplorerState, path: string) {
  return current === original && !current.tabs.length && !current.active ? openFile(current,path) : current;
}
export function useDefaultReadme(wide:boolean,projectId:string,base:string[],state:ExplorerState,setState:Dispatch<SetStateAction<ExplorerState>>) {
  const initial=useRef(state), done=useRef(Boolean(state.tabs.length || state.active));
  const read=useRpc(projectDirectory);
  const list=useInfiniteQuery({queryKey:[...base,"tree",""],initialPageParam:0,queryFn:({pageParam})=>read({projectId,path:"",offset:pageParam}),getNextPageParam:page=>page.next??undefined,enabled:wide&&!done.current});
  useEffect(()=>{
    if(!wide||done.current||!list.data) return;
    const entries=list.data.pages.flatMap(p=>p.entries);
    const exact=entries.some(e=>e.kind==="file"&&e.name==="README.md");
    if(!exact&&list.hasNextPage) { if(list.data.pages.length<50&&!list.isFetchingNextPage) void list.fetchNextPage(); return; }
    done.current=true;
    const path=rootReadme(entries);
    if(path) setState(current=>defaultReadmeState(current,initial.current,path));
  },[wide,list.data,list.hasNextPage,list.isFetchingNextPage]);
}
