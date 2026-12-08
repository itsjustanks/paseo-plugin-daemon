import React from "react";
import {act,create} from "react-test-renderer";
import {expect,it,vi} from "vitest";
import {smartFolderGroups,failedToday,nextLocalMidnight,useFolderClock} from "../client/chat-smart-folders";
import {chatDirectory,workspaceOutline} from "../client/chat-sidebar-model";
it("requires raw failure on the same chat, never attention or unrelated last activity",()=>{
  const now=new Date(2026,11,8,12).getTime(),today=new Date(2026,11,8,9).toISOString();
  expect(smartFolderGroups({status:"idle",lastActivityAt:today})).toEqual([]);
  expect(smartFolderGroups({status:"error"})).toEqual([]);
  expect(smartFolderGroups({status:"error",lastActivityAt:today})).toEqual(["failed-activity:"+today]);
  for(const value of [undefined,"invalid",new Date(2026,11,7,23,59).toISOString(),new Date(now+1).toISOString()]) expect(failedToday(value,now)).toBe(false);
  expect(failedToday(today,now)).toBe(true);
  expect(failedToday(today,new Date(2026,11,9,0).getTime())).toBe(false);
  expect(smartFolderGroups({status:"running"})).toEqual(["working-now"]);
  expect(smartFolderGroups({status:"idle",backgroundWork:{count:1}})).toEqual(["working-now"]);
  expect(smartFolderGroups({status:"closed"})).toEqual([]);
});
it("uses local midnight including daylight saving rather than a rolling 24 hours",()=>{
  const previous=process.env.TZ;process.env.TZ="America/New_York";
  try {
    const midnight=new Date(2026,2,8,0).getTime();
    expect(nextLocalMidnight(midnight)-midnight).toBe(23*3600000);
    expect(failedToday("2026-03-08T04:59:59Z",new Date(2026,2,8,12).getTime())).toBe(false);
    expect(failedToday("2026-03-08T05:00:00Z",new Date(2026,2,8,12).getTime())).toBe(true);
  }finally{if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous;}
});
it("filters retain true workspace ancestors and search without borrowing a sibling's timestamp",()=>{
  const ref=(kind:any,id:string)=>({kind,id,hostId:"h",key:JSON.stringify(["h",id])});
  const ws=ref("workspace","w"),project=ref("project","p"),failed=ref("agent","f"),idle=ref("agent","i");
  const now=new Date(2026,11,8,12).getTime(),today=new Date(2026,11,8,9).toISOString();
  const make=(date:string)=>chatDirectory([{key:project.key,title:"Project",items:[ws]},{key:"ws-name:"+ws.key,title:"Workspace",items:[ws]}],[{key:"activity",items:[failed,idle]},{key:"workspace:"+ws.key,items:[failed,idle]},{key:"name:"+failed.key,title:"Failed build",items:[failed]},{key:"status:Error",items:[failed]},{key:"failed-activity:"+date,items:[failed]},{key:"time:"+today,items:[idle]},{key:"working-now",items:[idle]}]);
  const rows=(d:any,folder:string,query="")=>workspaceOutline(d,folder,query,"Activity",new Map(),new Set(),[],now).entries.filter(e=>e.kind!=="section");
  expect(rows(make(today),"failed-today").some(e=>e.kind==="workspace")).toBe(true);
  expect(rows(make(today),"failed-today","unmatched")).toEqual([]);
  expect(rows(make(new Date(2026,11,7,9).toISOString()),"failed-today")).toEqual([]);
  expect(rows(make(today),"working-now").some(e=>e.kind==="workspace")).toBe(true);
});

it("refreshes at midnight without waiting for chat updates",async()=>{
  vi.useFakeTimers();const start=new Date(2026,11,8,23,59,59).getTime();vi.setSystemTime(start);
  let clock=0;function Probe(){clock=useFolderClock();return null;}let ui:ReturnType<typeof create> | undefined;
  try {
    await act(async()=>{ui=create(React.createElement(Probe));});expect(clock).toBe(start);
    await act(async()=>{vi.advanceTimersByTime(2000);});
    expect(new Date(clock).getDate()).toBe(9);
    expect(failedToday(new Date(start).toISOString(),clock)).toBe(false);
  }finally{await act(async()=>ui?.unmount());vi.useRealTimers();}
});
