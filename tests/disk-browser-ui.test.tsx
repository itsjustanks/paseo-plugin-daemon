vi.mock("../client/feedback", () => ({ useCopy: () => calls.copy }));
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { it, expect, vi } from "vitest";
const calls = vi.hoisted(() => ({ copy: vi.fn(), roots: vi.fn(async () => [{ label: "Home", path: "/fixture" }]), list: vi.fn(async ({ path, offset = 0 }: { path: string; offset?: number }) => ({ path, parent: path === "/fixture" ? "/" : "/fixture", partial: false, nextOffset: path === "/fixture" && offset === 0 ? 100 : null, note: "metadata only", entries: path === "/fixture" ? [{ name: "folder", path: "/fixture/folder", kind: "directory", allocated: 4096, measured: false, partial: false, note: "not measured" }] : [] })), measure: vi.fn(async ({path}: {path:string}) => ({ id: "job", path, startedAt: "fixture time", phase: "partial", entries: [{name:"export.bin",path:path+"/export.bin",kind:"file",allocated:8192,measured:true,partial:false,note:null},{name:"measured-folder",path:path+"/measured-folder",kind:"directory",allocated:4096,measured:true,partial:false,note:null}], visited: 10, note: "bound reached" })) }));
vi.mock("@getpaseo/plugin/client", () => ({ useRpc: (contract: {name:string}) => calls[contract.name.split(".").pop() as keyof typeof calls] ?? vi.fn() }));
vi.mock("react-native", () => ({ View: "View", Text: "Text", TextInput: "TextInput", Pressable: "Pressable" }));
vi.mock("../client/ui", () => ({ Button: (props: object) => React.createElement("Button", props), Section: ({ children }: {children: React.ReactNode}) => <>{children}</>, useTokens: () => ({ text: {}, color: {} }) }));
const { DiskBrowserSection } = await import("../client/disk-browser");
it("browses only when requested, drills down/back, and never measures on navigation", async () => {
  const client = new QueryClient({ defaultOptions: {queries: {retry:false, gcTime:0}} });
  let ui!: ReactTestRenderer;
  const tick = async () => act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
  const press = async (label: string) => act(async () => ui.root.findByProps({label}).props.onPress());
  try {
    await act(async () => { ui = create(<QueryClientProvider client={client}><DiskBrowserSection hostId="fixture" /></QueryClientProvider>); });
    expect(calls.roots).not.toHaveBeenCalled(); expect(calls.list).not.toHaveBeenCalled();
    await press("Browse host disk"); await tick(); await press("Home"); await tick();
    expect(calls.list).toHaveBeenCalledWith({path:"/fixture", offset:0});
    expect(calls.measure).not.toHaveBeenCalled();
    await press("Open folder"); await tick();
    expect(calls.list).toHaveBeenLastCalledWith({path:"/fixture/folder", offset:0});
    await press("Back"); await tick();
    expect(ui.root.findByProps({accessibilityLabel:"Absolute host directory"}).props.value).toBe("/fixture");
    await press("Next page"); await tick();
    expect(calls.list).toHaveBeenLastCalledWith({path:"/fixture", offset:100});
    await press("First page"); await tick();
    await press("Measure directory contents…"); await tick();
    expect(calls.measure).toHaveBeenCalledOnce(); expect(calls.measure).toHaveBeenCalledWith({path:"/fixture"});
    expect(JSON.stringify(ui.toJSON())).toContain("lower bounds");
    await act(async()=>ui.root.findByProps({accessibilityLabel:"Search disk records on this page"}).props.onChangeText("export.bin"));
    await press("Copy Gen-UI table");
    expect(calls.copy).toHaveBeenCalledWith(expect.stringContaining("measured-folder"), "Gen-UI table copied");
    expect(calls.measure).toHaveBeenCalledOnce();

  } finally { await act(async () => ui?.unmount()); client.clear(); }
});
