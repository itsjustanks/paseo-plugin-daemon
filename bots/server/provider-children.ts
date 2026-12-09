import { localDaemon } from "./schedules";

const settled = new Set(["idle", "completed", "failed", "canceled", "closed", "error"]);

export function providerReader(home: string) {
  const connect = localDaemon(home);
  return (agentId: string) => connect(async client => {
    const result = await client.listProviderSubagents(agentId, { timeout: 10000 });
    if (result.error || result.parentAgentId !== agentId) throw new Error("Could not read this chat’s provider subagents.");
    return result.subagents.filter(child => child.parentAgentId === agentId).map(child => ({
      provider: child.provider, description: child.description ?? null, subtitle: child.subtitle ?? null, cwd: child.cwd ?? null,
      id: child.id, parent: child.parentSubagentId ?? null, title: child.title ?? "", status: child.status,
    }));
  });
}

export function chatTitleWriter(home: string) {
  const connect = localDaemon(home);
  return (agentId: string, name: string) => connect(client => client.updateAgent(agentId, { name }));
}

/** Read-only guest projection. All IDs are owner-selected; never an arbitrary timeline endpoint. */
export function guestReader(home: string) {
  const connect=localDaemon(home);
  type Target={kind:"native"|"workspace-chat";id:string}|{kind:"provider";id:string;parentAgentId:string};
  return (root:string,selected:readonly Target[]|null,hostId?:string)=>connect(async client=>{
    type Agent=NonNullable<Awaited<ReturnType<typeof client.fetchAgent>>>["agent"];
    const cache=new Map<string,Agent|undefined>();
    const agent=async(id:string)=>{
      if(!cache.has(id))cache.set(id,(await client.fetchAgent(id))?.agent);
      const value=cache.get(id);
      if(!value || value.id!==id || value.archivedAt)throw Error("Shared chat unavailable.");
      return value;
    };
    const rootAgent = await agent(root);
    const descendant=async(id:string)=>{
      const seen=new Set<string>();let current=id;
      while(current!==root && seen.size<12 && !seen.has(current)){
        seen.add(current);const value=await agent(current),labels=value.labels;
        const server=labels?.["paseo.parent-server-id"];
        if(server && server!==hostId)throw Error("Cross-host chat is not in this share.");
        current=labels?.["paseo.parent-agent-id"] ?? "";
      }
      if(current!==root)throw Error("Chat is not a descendant of this share.");
    };
    const providers=async(parent:string)=>{
      await descendant(parent);
      const reply=await client.listProviderSubagents(parent,{timeout:8000});
      if(reply.error || reply.parentAgentId!==parent)throw Error("Provider subchats unavailable.");
      return reply.subagents.filter(c=>c.parentAgentId===parent).slice(0,100);
    };
    if(selected===null){
      const list=await client.fetchAgents({page:{limit:200},filter:{includeArchived:false},timeout:8000});
      for(const {agent:value} of list.entries)if(!cache.has(value.id))cache.set(value.id,value);
      const native: {target:Target;title:string}[]=[];
      for(const {agent:value} of list.entries){
        if(value.id===root || native.length>=8)continue;
        try {await descendant(value.id);native.push({target:{kind:"native",id:value.id},title:value.title || "Child chat"});}catch{/* Unrelated/private chats never enter the owner picker. */}
      }
      const targets=[...native];
      for(const parent of [root,...native.map(c=>c.target.id)]){
        try {for(const child of await providers(parent)){
          if(targets.length>=40)break;
          targets.push({target:{kind:"provider",id:child.id,parentAgentId:parent},title:child.description?.trim() || child.title?.trim() || "Provider subchat"});
        }}catch{/* Older providers may have no subchat API. */}
      }
      return {targets,chats:[]};
    }
    if(selected.length>4)throw Error("Too many selected subchats.");
    const chats=[];
    const nativeIds = new Set<string>();
    for(const target of [{kind:"native",id:root} as Target,...selected]){
      let title:string,status:string,activeTurn: string | undefined,rows: {turnId?: string; item:{type:string;text?:string}}[];
      let draftOnly = false, projectedAssistant = true;
      if (target.kind !== "provider") {
        if (nativeIds.has(target.id)) throw Error("A chat was selected twice.");
        nativeIds.add(target.id);
        const value = await agent(target.id);
        if (target.kind === "workspace-chat") {
          if (!rootAgent.workspaceId || value.workspaceId !== rootAgent.workspaceId)
            throw Error("This chat is no longer in the shared workspace.");
        } else {
          await descendant(target.id);
        }
        title=value.title || "Chat";status=value.status;
        const reply=await client.fetchAgentTimeline(target.id,{direction:"tail",limit:60});
        if (reply.error || reply.agentId !== target.id) throw Error("Timeline does not belong to this share.");
        const verifySnapshot = (snapshot: Agent) => {
          if (snapshot.id !== target.id || snapshot.archivedAt || snapshot.workspaceId !== value.workspaceId ||
            snapshot.labels?.["paseo.parent-agent-id"] !== value.labels?.["paseo.parent-agent-id"] ||
            snapshot.labels?.["paseo.parent-server-id"] !== value.labels?.["paseo.parent-server-id"])
            throw Error("This chat changed while reading the share.");
        };
        if (reply.agent) verifySnapshot(reply.agent);
        const before = reply.agent ?? value;
        status = before.status;
        activeTurn = before.activeTurn?.turnId;
        if (!activeTurn && settled.has(status)) {
          const after = (await client.fetchAgent(target.id))?.agent;
          if (!after) throw Error("Shared chat unavailable.");
          verifySnapshot(after);
          draftOnly = after.status !== status || !!after.activeTurn || after.updatedAt !== before.updatedAt;
        }
        projectedAssistant = reply.projection !== "canonical";
        rows = reply.entries;
      }else{
        const children=await providers(target.parentAgentId),byId=new Map(children.map(c=>[c.id,c]));
        const child=byId.get(target.id);if(!child)throw Error("Provider subchat is not in this share.");
        let current=child,seen=new Set<string>();
        while(current.parentSubagentId){
          if(seen.has(current.id))throw Error("Invalid provider lineage.");seen.add(current.id);
          const parent=byId.get(current.parentSubagentId);if(!parent)throw Error("Invalid provider lineage.");current=parent;
        }
        const reply=await client.fetchProviderSubagentTimeline(target.parentAgentId,target.id,{direction:"tail",limit:60,timeout:8000});
        if(reply.error || reply.parentAgentId!==target.parentAgentId || reply.subagentId!==target.id)throw Error("Provider subchat unavailable.");
        title=child.description?.trim() || child.title?.trim() || "Provider subchat";status=child.status;rows=reply.rows;
      }
      chats.push({title,status,messages:rows.slice(-60).flatMap(({item,turnId})=>{
        if ((item.type !== "user_message" && item.type !== "assistant_message") || typeof item.text !== "string") return [];
        if (item.type === "assistant_message" && !projectedAssistant) return [];
        const draft = item.type === "assistant_message" && (draftOnly || ((activeTurn !== undefined || !settled.has(status)) &&
          (activeTurn === undefined || turnId === undefined || turnId === activeTurn)));
        return [{role:item.type==="user_message" ? "user" : "assistant",text:item.text.slice(0,4000), ...(draft ? {draft: true} : {})}];
      })});
    }
    return {targets:[],chats};
  });
}
