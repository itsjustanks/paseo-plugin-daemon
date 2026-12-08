import {afterAll,beforeAll,expect,it} from "vitest";
import {mkdtemp,chmod,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createServer,type Server} from "node:net";
import {build} from "esbuild";
import {execFileSync} from "node:child_process";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";
import {registerSecretsMcp,SECRETS_MCP_ID} from "../server/secrets-mcp/register";
let root:string,socket:string,entry:string,broker:Server;
const seen:any[]=[];const pending=new Map<string,{session:string,status:string}>();let serial=0;
const clients:Client[]=[];const errors:string[]=[];
beforeAll(async()=>{
 root=await mkdtemp(join(tmpdir(),'secrets-mcp-'));await chmod(root,0o700);socket=join(root,'broker.sock');entry=join(root,'secrets.cjs');
 execFileSync(process.execPath,['scripts/build-secrets-mcp.mjs','--output',entry],{stdio:'pipe'});
 const bundle=await build({entryPoints:['server/secrets-mcp/entry.ts'],write:false,bundle:true,platform:'node',target:'node20',format:'cjs',metafile:true});
 expect(Object.keys(bundle.metafile!.inputs).some(p=>p.includes('server/vault')||p.includes('node:sqlite'))).toBe(false);
 broker=createServer(s=>{let line='';s.on('data',chunk=>{line+=chunk;const end=line.indexOf('\n');if(end<0)return;const input=JSON.parse(line.slice(0,end));seen.push(input);
  let result:any={ok:false,error:'synthetic private broker details'};
  if(input.op==='search')result={ok:true,entries:[{name:'SYNTHETIC_KEY',kind:'secret',value:'FORBIDDEN_DISCOVERY',notes:'FORBIDDEN_NOTES'}],history:['FORBIDDEN_HISTORY'],hasMore:false};
  if(input.op==='request'){const id='r'+(++serial);pending.set(id,{session:input.session,status:'pending'});result={ok:true,requestId:id,status:'pending',expiresAt:Date.now()+60000,value:'FORBIDDEN_PENDING'};}
  if(input.op==='collect'){const row=pending.get(input.requestId);result={ok:true,status:!row||row.session!==input.session?'unavailable':row.status,value:'SYNTHETIC_APPROVED_FIELD',access:{password:'FORBIDDEN_RECORD'}};if(row&&row.session===input.session&&row.status==='delivered')row.status='unavailable';}
  if(input.op==='search'&&input.query==='failure')result={ok:false,error:'FORBIDDEN_PRIVATE_DIAGNOSTIC'};
  s.end(JSON.stringify(result)+'\n');});});await new Promise<void>(resolve=>broker.listen(socket,resolve));await chmod(socket,0o600);
});
afterAll(async()=>{for(const client of clients)await client.close();await new Promise<void>(r=>broker.close(()=>r()));await rm(root,{recursive:true,force:true});});
async function connect(path=socket){const transport=new StdioClientTransport({command:process.execPath,args:[entry],cwd:root,env:{SUPERPOWERS_SECRETS_SOCKET:path,ELECTRON_RUN_AS_NODE:'1'},stderr:'pipe'});transport.stderr?.on('data',v=>errors.push(String(v)));const client=new Client({name:'synthetic-test',version:'1'});clients.push(client);await client.connect(transport);return client;}
const value=(r:any)=>JSON.parse(r.content[0].text);
it('initializes packaged SDK stdio, lists real tools, discovers labels and binds consent to a private process session',async()=>{
 const a=await connect(),b=await connect();expect((await a.listTools()).tools.map(t=>t.name)).toEqual(['secrets_search','secrets_request','secrets_collect']);
 const search=await a.callTool({name:'secrets_search',arguments:{query:'SYNTHETIC',limit:2}});expect(value(search)).toEqual({ok:true,entries:[{name:'SYNTHETIC_KEY',kind:'secret'}],hasMore:false});
 const request=await a.callTool({name:'secrets_request',arguments:{name:'SYNTHETIC_KEY',field:'value',purpose:'Synthetic test'}});const id=value(request).requestId;expect(JSON.stringify(request)).not.toContain('FORBIDDEN');
 const own=seen.find(x=>x.op==='request');expect(own.session).toMatch(/^[a-f0-9]{64}$/);expect(JSON.stringify(request)).not.toContain(own.session);
 expect(value(await a.callTool({name:'secrets_collect',arguments:{requestId:id}}))).toEqual({ok:true,status:'pending'});
 for(const state of ['denied','expired','unavailable']){pending.get(id)!.status=state;expect(value(await a.callTool({name:'secrets_collect',arguments:{requestId:id}}))).toEqual({ok:true,status:state});}
 pending.get(id)!.status='delivered';
 expect(value(await b.callTool({name:'secrets_collect',arguments:{requestId:id}}))).toEqual({ok:true,status:'unavailable'});
 expect(value(await a.callTool({name:'secrets_collect',arguments:{requestId:id}}))).toEqual({ok:true,status:'delivered',value:'SYNTHETIC_APPROVED_FIELD'});
 expect(value(await a.callTool({name:'secrets_collect',arguments:{requestId:id}}))).toEqual({ok:true,status:'unavailable'});
 expect(seen.filter(x=>x.op==='collect'&&x.session!==own.session)[0].session).not.toBe(own.session);
 const bad=await a.callTool({name:'secrets_request',arguments:{name:'SYNTHETIC_KEY',field:'value',purpose:'Synthetic',session:'attacker'}});expect(bad.isError).toBe(true);
 const failure=await a.callTool({name:'secrets_search',arguments:{query:'failure'}});expect(failure.isError).toBe(true);expect(JSON.stringify(failure)).not.toContain('FORBIDDEN_PRIVATE_DIAGNOSTIC');
 expect(errors.join('')).not.toContain('SYNTHETIC_APPROVED_FIELD');expect(errors.join('')).not.toContain(own.session);
});
it('keeps new-chat injection opt-in and provider scoped without trust changes or collisions',async()=>{
 let hook:any;let removed=false,enabled=false;let sockets=0;
 const close=registerSecretsMcp({before:(_event:any,fn:any)=>{hook=fn;return()=>{removed=true;};}} as any,{enabled:async()=>enabled,socketPath:async()=>{sockets++;return socket;},entryPath:async()=>entry});
 const context={signal:new AbortController().signal,paseo:{config:{get:async()=>({config:{providers:{custom:{extends:'codex'}}}})}}};
 const request={config:{provider:'custom',mcpServers:{existing:{type:'stdio',command:'keep'}},toolPolicy:{preapproved:[]}}};
 expect(await hook({request},context)).toBe(request);expect(sockets).toBe(0);enabled=true;
 const next=await hook({request},context);expect(next.config.mcpServers.existing).toBe(request.config.mcpServers.existing);expect(next.config.toolPolicy).toBe(request.config.toolPolicy);
 expect(next.config.mcpServers[SECRETS_MCP_ID]).toMatchObject({command:process.execPath,args:[entry],env:{SUPERPOWERS_SECRETS_SOCKET:socket,ELECTRON_RUN_AS_NODE:'1',NODE_OPTIONS:'',NODE_PATH:''}});
 for(const config of [{...request.config,provider:'unknown'},{...request.config,internal:true},{...next.config}]){const original={config};expect(await hook({request:original},context)).toBe(original);}
 close();expect(removed).toBe(true);expect(await hook({request},context)).toBe(request);
});
it('skips missing bundle and failing accessors without blocking creation',async()=>{
 let hook:any;registerSecretsMcp({before:(_e:any,fn:any)=>{hook=fn;return()=>{};}} as any,{enabled:async()=>true,socketPath:async()=>{throw Error('private detail');},entryPath:entry+'missing.cjs'});
 const request={config:{provider:'codex'}};expect(await hook({request},{signal:new AbortController().signal})).toBe(request);
 registerSecretsMcp({before:(_e:any,fn:any)=>{hook=fn;return()=>{};}} as any,{enabled:async()=>true,socketPath:async()=>{throw Error('private detail');},entryPath:entry});expect(await hook({request},{signal:new AbortController().signal})).toBe(request);
});

it('uses only the injected owning-host socket for discovery',async()=>{
 const otherPath=join(root,'other.sock');const other=createServer(s=>s.once('data',()=>s.end(JSON.stringify({ok:true,entries:[{name:'OTHER_HOST_LABEL',kind:'login'}]})+'\n')));
 await new Promise<void>(r=>other.listen(otherPath,r));await chmod(otherPath,0o600);
 try {const client=await connect(otherPath);expect(value(await client.callTool({name:'secrets_search',arguments:{limit:1}})).entries).toEqual([{name:'OTHER_HOST_LABEL',kind:'login'}]);await client.close();}
 finally{await new Promise<void>(r=>other.close(()=>r()));}
});
