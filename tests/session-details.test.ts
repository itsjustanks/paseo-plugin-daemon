import {expect,it} from "vitest";
import {sessionIdentity,sessionDetails,paseoCommands,shellQuote} from "../shared/provider-subagents";
it("uses actual runtime/provider persistence IDs and preserves every raw character",()=>{
  const info=sessionIdentity({id:"paseo",provider:"codex",model:"configured",runtimeInfo:{sessionId:"thread's $(value)",model:"effective"},persistence:{sessionId:"older"},cwd:"/my project"});
  expect(info).toMatchObject({paseoId:"paseo",sessionId:"thread's $(value)",model:"effective",resumeCommand:"codex resume 'thread'\\''s $(value)'"});
  expect(sessionDetails(info)).toContain("Provider session ID: thread's $(value)");
  expect(paseoCommands(info,"/daemon home")).toEqual({attach:"paseo --home '/daemon home' attach 'paseo'",import:"paseo --home '/daemon home' import 'thread'\\''s $(value)' --provider 'codex' --cwd '/my project'"});
  expect(shellQuote("a'b")).toBe("'a'\\''b'");
});
it.each(["conversationId","sessionId","threadId","id"])("decodes public plugin envelopes using %s with the installed caller contract",key=>{
  const raw="plugin:"+JSON.stringify({version:1,data:{[key]:"actual"}});
  const info=sessionIdentity({id:"paseo",provider:"unknown",persistence:{sessionId:raw}});
  expect(info).toMatchObject({sessionId:"actual",rawSessionId:raw,resumeCommand:null});
  expect(paseoCommands(info).import).toContain(shellQuote(raw));
});
it("handles missing, legacy and malformed sessions without inventing a token/model",()=>{
  expect(sessionIdentity({id:"paseo",provider:"claude",persistence:{sessionId:"plugin:bad",nativeHandle:"opaque-handle"}}))
    .toMatchObject({sessionId:null,nativeHandle:"opaque-handle",model:null,resumeCommand:"claude --resume 'opaque-handle'"});
  const legacy=sessionIdentity({id:"paseo",provider:"claude",runtimeInfo:{sessionId:""},persistence:{sessionId:"persisted"}});
  expect(legacy.resumeCommand).toBe("claude --resume 'persisted'");
  expect(sessionIdentity({id:"paseo",provider:"opencode",persistence:{metadata:{pluginProviderPersistence:{data:{conversationId:"conversation"}}}}}).resumeCommand)
    .toBe("opencode --session 'conversation'");
  expect(paseoCommands(sessionIdentity({id:"paseo",provider:"unknown"})).import).toBeNull();
});

it.each([["agy","agy --conversation"],["custom-antigravity","agy --conversation"],["Hermes","hermes --resume"],["pi","pi --session"],["omp","omp --session"]])("retains installed %s resume mapping and quotes envelope IDs",(provider,command)=>{
  const raw="plugin:"+JSON.stringify({version:1,data:{conversationId:"id's $(text)"}});
  expect(sessionIdentity({id:"paseo",provider,persistence:{sessionId:raw}}).resumeCommand).toBe(command+" "+shellQuote("id's $(text)"));
});
it("keeps native handles distinct while using supported handle resume tokens",()=>{
  const info=sessionIdentity({id:"paseo",provider:"pi",persistence:{nativeHandle:"/path with spaces/session.jsonl"}});
  expect(info.sessionId).toBeNull();expect(info.resumeCommand).toBe("pi --session '/path with spaces/session.jsonl'");
});
