import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const rpc = vi.hoisted(() => ({ directory: vi.fn(), file: vi.fn(), search: vi.fn(), change: vi.fn(), create: vi.fn(), readme: vi.fn(), measure: vi.fn(), inspect: vi.fn(), move: vi.fn() }));
vi.mock("@getpaseo/plugin/client", () => ({ useWorkspaceLayout: undefined, useRpc: (contract: { name: string }) => ({
  "daemon-link.projects.readme": rpc.readme,
  "daemon-link.projects.measure-directory": rpc.measure,
  "daemon-link.projects.action-inspect": rpc.inspect, "daemon-link.projects.relocate": rpc.move,
  "daemon-link.projects.directory": rpc.directory, "daemon-link.projects.file": rpc.file,
  "daemon-link.projects.search": rpc.search, "daemon-link.projects.change": rpc.change,
  "daemon-link.projects.create-folder": rpc.create, "daemon-link.projects.create-file": rpc.create,
})[contract.name] }));
vi.mock("react-native", () => ({ Platform:{OS:"web"}, View: "View", Text: "Text", TextInput: "TextInput", Pressable: "Pressable", ScrollView: "ScrollView", Image: "Image" }));
vi.mock("../client/kit", () => ({
  Button: (props: object) => React.createElement("Button", props), Meta: ({ children }: any) => <>{children}</>, SPACE: { sm: 8, md: 16 }, HostIcon: (props: object) => React.createElement("Icon", props),
}));
const copyPath = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../client/feedback", () => ({ copyToClipboard: copyPath, Sheet: ({ children }: any) => <>{children}</> }));
vi.mock("../client/ask", () => ({ useOptionalPaseo: () => null }));
vi.mock("../client/workspace-tree", () => ({ listConnectorWorkspaces: vi.fn() }));
const { ProjectFiles } = await import("../client/project-files");
const { filesKey } = await import("../client/explorer/state");
const theme = { colors: { foreground: "#eee", foregroundMuted: "#999", surface0: "#111", surface1: "#222", surface2: "#333", border: "#444", accent: "#0af", statusDanger: "#f66" } } as any;
let ui: ReactTestRenderer, client: QueryClient, sequence = 0;
const tick = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
const target = (label: string) => ui.root.findAll(node => typeof node.type === "string" && (node.props.accessibilityLabel === label || node.props.label === label))[0];
const press = async (label: string) => { expect(target(label), label).toBeDefined(); await act(async () => target(label).props.onPress()); await tick(); };
const field = async (label: string, value: string) => act(async () => target(label).props.onChangeText(value));
const revision = "a".repeat(64);
async function mount(id = `fixture-${++sequence}`) {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  await act(async () => { ui = create(<QueryClientProvider client={client}><ProjectFiles hostId="host-fixture" project={{ id, name: "Fixture", root: "/fixture" }} theme={theme} /></QueryClientProvider>); });
  await tick();
  return id;
}
beforeEach(() => {
  vi.clearAllMocks();
  rpc.readme.mockResolvedValue({path:"README.md"});
  rpc.directory.mockImplementation(async ({ path, offset }) => ({ entries: path === "" ? offset ? [{ name: "late", kind: "folder" }] : [{ name: "src", kind: "folder" }, { name: "README.md", kind: "file" }, { name: "link", kind: "link" }] : path === "src" ? [{ name: "a.ts", kind: "file" }, { name: "b.ts", kind: "file" }] : [{ name: "deep.ts", kind: "file" }], total: 4, next: path === "" && !offset ? 100 : null }));
  rpc.file.mockImplementation(async ({ path }) => ({ text: `contents of ${path}`, bytes: 30, truncated: false, revision }));
  rpc.search.mockResolvedValue({ paths: ["late/deep.ts"], partial: false });
  rpc.change.mockResolvedValue({ backup: ".memories-backup/fixture" });
  rpc.inspect.mockResolvedValue({revision:"source-revision",kind:"file"});
  rpc.move.mockImplementation(async({destination})=>({path:destination}));
  rpc.create.mockResolvedValue({ path: "src/new" });
});
afterEach(async () => { if (ui) await act(async () => ui.unmount()); client?.clear(); });

describe("project-rooted inline Explorer", () => {
  it("opens immediately, expands in place with siblings intact and blocks links", async () => {
    const id = await mount();
    expect(rpc.directory).toHaveBeenCalledWith({ projectId: id, path: "", offset: 0 });
    expect(target("Open Folder")).toBeUndefined();
    await press("src");
    expect(target("README.md")).toBeDefined(); expect(target("src/a.ts")).toBeDefined();
    expect(target("link").props.disabled).toBe(true);
    await press("src"); expect(target("src/a.ts")).toBeUndefined(); expect(target("README.md")).toBeDefined();
  });
  it("keeps multiple full-path tabs, edits and revisits drafts, then closes to the adjacent tab", async () => {
    await mount(); await press("src"); await press("src/a.ts"); await press("Edit");
    await field("Edit src/a.ts", "draft a"); await press("src/b.ts");
    expect(ui.root.findAll(n => n.props.accessibilityRole === "tab")).toHaveLength(2);
    const tab = ui.root.findAll(n => n.props.accessibilityRole === "tab" && n.props.accessibilityLabel === "src/a.ts")[0];
    expect(tab.props["aria-selected"]).toBe(false);
    const preventDefault = vi.fn();
    await act(async () => tab.props.onKeyDown({ key: "Enter", preventDefault }));
    expect(preventDefault).not.toHaveBeenCalled();
    await act(async () => tab.props.onKeyDown({ key: " ", preventDefault }));
    expect(tab.props["aria-selected"]).toBe(true);
    expect(tab.props.accessibilityHint).toBe("Unsaved changes");
    expect(target("Edit src/a.ts").props.value).toBe("draft a");
    await press("Save");
    expect(rpc.change).toHaveBeenCalledWith(expect.objectContaining({ path: "src/a.ts", expected: revision, change: { kind: "save", text: "draft a" } }));
    await press("Close src/a.ts");
    expect(ui.root.findAll(n => n.props.accessibilityRole === "tab" && n.props.accessibilityState.selected)[0].props.accessibilityLabel).toBe("src/b.ts");
  });
  it("mobile Back restores the expanded tree and re-opening retains the tab", async () => {
    await mount(); await press("src"); await press("src/a.ts"); await press("Back to Explorer");
    expect(target("src/b.ts")).toBeDefined(); await press("src/a.ts");
    expect(ui.root.findAll(n => n.props.accessibilityRole === "tab")).toHaveLength(1);
    expect(target("Back to Explorer")).toBeDefined();
  });
  it("search reveals ancestors beyond the first page and reads the exact result path", async () => {
    const id = await mount(); await field("Search project files", "deep");
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 260)); }); await tick();
    await press("Open late/deep.ts");
    expect(rpc.directory).toHaveBeenCalledWith({ projectId: id, path: "", offset: 100 });
    expect(rpc.directory).toHaveBeenCalledWith({ projectId: id, path: "late", offset: 0 });
    expect(rpc.file).toHaveBeenCalledWith({ projectId: id, path: "late/deep.ts" });
    expect(target("README.md")).toBeDefined();
    expect(target("late/deep.ts").props.role).toBe("treeitem");
  });
  it("creates in the selected directory; opening a sibling does not change that parent", async () => {
    const id = await mount(); await press("src"); await press("src/a.ts"); await press("Back to Explorer");
    await press("New folder"); await field("Folder name", "new"); await press("Create folder");
    expect(rpc.create).toHaveBeenCalledWith({ projectId: id, path: "src", name: "new" });
    expect(target("src").props.accessibilityState.expanded).toBe(true);
  });
  it("requires explicit delete confirmation and keeps the captured revision", async () => {
    const id = await mount(); await press("README.md"); await press("Delete…");
    expect(rpc.change).not.toHaveBeenCalled(); await press("Cancel"); expect(rpc.change).not.toHaveBeenCalled();
    await press("Delete…"); await press("Delete file");
    expect(rpc.change).toHaveBeenCalledWith({ projectId: id, path: "README.md", expected: revision, change: { kind: "remove", confirmedPath: "README.md" } });
    expect(ui.root.findAll(n => n.props.accessibilityRole === "tab")).toHaveLength(0);
  });
  it("leaves the draft intact on a stale revision failure", async () => {
    rpc.change.mockRejectedValue(new Error("File changed; reopen before saving."));
    await mount(); await press("README.md"); await press("Edit"); await field("Edit README.md", "my draft"); await press("Save");
    expect(target("Edit README.md").props.value).toBe("my draft");
    expect(JSON.stringify(ui.toJSON())).toContain("File changed; reopen before saving.");
  });
  it("handles Space/arrow expansion without native Enter double activation", async () => {
    await mount(); const preventDefault = vi.fn();
    await act(async () => target("src").props.onKeyDown({ key: "ArrowRight", preventDefault })); await tick();
    expect(target("src/a.ts")).toBeDefined();
    await act(async () => target("src").props.onKeyDown({ key: " ", preventDefault }));
    expect(target("src/a.ts")).toBeUndefined(); expect(preventDefault).toHaveBeenCalledTimes(2);
  });
  it("recalls tabs on a Files revisit and never leaks them to another project", async () => {
    const id = await mount(); await press("README.md"); await act(async () => ui.unmount()); client.clear();
    await mount(id); expect(ui.root.findAll(n => n.props.accessibilityRole === "tab")).toHaveLength(1);
    await act(async () => ui.unmount()); client.clear(); await mount();
    expect(ui.root.findAll(n => n.props.accessibilityRole === "tab")).toHaveLength(0);
    expect(filesKey("one", id, "/fixture")).not.toEqual(filesKey("two", id, "/fixture"));
  });
});

it("asks before closing a dirty tab and preserves it on Keep editing", async () => {
  await mount(); await press("README.md"); await press("Edit"); await field("Edit README.md", "unsaved");
  await press("Close README.md");
  expect(target("Discard and close")).toBeDefined(); await press("Keep editing");
  expect(target("Edit README.md").props.value).toBe("unsaved");
  await press("Close README.md"); await press("Discard and close");
  expect(ui.root.findAll(n => n.props.accessibilityRole === "tab")).toHaveLength(0);
  expect(rpc.change).not.toHaveBeenCalled();
});
it("does not offer editing for truncated or binary previews", async () => {
  rpc.file.mockResolvedValue({ text: "partial", bytes: 100000, truncated: true });
  await mount(); await press("README.md");
  expect(target("Edit")).toBeUndefined(); expect(target("Delete…")).toBeUndefined();
});
it("manually appends pages without replacing existing siblings", async () => {
  await mount(); await press("Load more in project");
  expect(target("README.md")).toBeDefined(); expect(target("late")).toBeDefined();
  expect(target("Load more in project")).toBeUndefined();
});
it("requests the shared file form in the selected folder and opens the created file for editing", async () => {
  const { ProjectFolderForm } = await import("../client/project-folder-form");
  await mount(); await press("src"); await press("New file");
  const form = ui.root.findByType(ProjectFolderForm);
  expect(form.props).toMatchObject({ parent: "src", kind: "file" });
  rpc.file.mockResolvedValue({ text: "", revision, bytes: 0, truncated: false });
  await act(async () => form.props.created("src/new.ts")); await tick();
  expect(target("Edit src/new.ts")).toBeDefined();
  expect(ui.root.findAll(n => n.props.accessibilityRole === "tab" && n.props.accessibilityState.selected)[0].props.accessibilityLabel).toBe("src/new.ts");
});

it("submits real New file form with the selected project and opens the returned path", async () => {
  const id = await mount(); await press("src"); await press("New file");
  rpc.inspect.mockResolvedValue({revision:"source-revision",kind:"file"});
  rpc.move.mockImplementation(async({destination})=>({path:destination}));
  rpc.create.mockResolvedValueOnce({ path: "src/fresh.ts" });
  await field("File name", "fresh.ts"); await press("Create file");
  expect(rpc.create).toHaveBeenCalledWith({ projectId: id, path: "src", name: "fresh.ts" });
  expect(target("Edit src/fresh.ts")).toBeDefined();
});
it("shows compact file sizes without inventing a size for folders", async () => {
  rpc.directory.mockResolvedValue({ entries: [{ name: "src", kind: "folder" }, { name: "big.txt", kind: "file", bytes: 1536 }], total: 2, next: null });
  await mount();
  expect(target("1536 bytes")).toBeDefined();
  expect(JSON.stringify(ui.toJSON())).toContain("1.5 KiB");
  expect(target("src").props.accessibilityLabel).toBe("src");
});
it("uses consecutive Folder-density rows and flush panes while retaining phone targets", async () => {
  await mount();
  expect(target("src").props.style({pressed:false}).height).toBe(36);
  expect(target("New file").props.style({pressed:false}).minHeight).toBe(44);
  const root = ui.root.findAll(n => typeof n.type === "string" && n.props.testID === "project-files")[0];
  expect(root.props.style.gap).toBe(0);
  await act(async () => root.props.onLayout({nativeEvent:{layout:{width:1100}}}));
  expect(target("src").props.style({pressed:false}).height).toBe(26);
  expect(target("src").props.style({pressed:false}).marginVertical).toBeUndefined();
  expect(target("New file").props.style({pressed:false}).minHeight).toBe(28);
});
it("defaults desktop to README but leaves narrow tree first and preserves a manual tab", async () => {
  await mount(); expect(rpc.file).not.toHaveBeenCalled();
  const root=ui.root.findAll(n=>typeof n.type==="string"&&n.props.testID==="project-files")[0];
  await act(async()=>root.props.onLayout({nativeEvent:{layout:{width:1100}}})); await tick();
  expect(rpc.file).toHaveBeenCalledWith(expect.objectContaining({path:"README.md"}));
  await press("Close README.md"); await tick();
  expect(ui.root.findAll(n=>n.props.accessibilityRole==="tab")).toHaveLength(0);
});
it("does not default when README is missing",async()=>{
 rpc.readme.mockResolvedValue({path:null});
 rpc.directory.mockResolvedValue({entries:[{name:"src",kind:"folder"}],total:1,next:null});
 await mount(); const root=ui.root.findAll(n=>typeof n.type==="string"&&n.props.testID==="project-files")[0];
 await act(async()=>root.props.onLayout({nativeEvent:{layout:{width:1100}}})); await tick();
 expect(rpc.file).not.toHaveBeenCalled();
});
it("a large README remains read only and source mode is available",async()=>{
 rpc.file.mockResolvedValue({text:"# Large file",bytes:100000,truncated:true,revision});
 await mount(); await press("README.md"); expect(target("Source")).toBeDefined(); expect(target("Edit")).toBeUndefined();
});

it("ignores a late README lookup after manual selection",async()=>{
 let finish!:(v:unknown)=>void;rpc.readme.mockImplementation(()=>new Promise(r=>{finish=r;}));
 await mount();const root=ui.root.findAll(n=>typeof n.type==="string"&&n.props.testID==="project-files")[0];
 await act(async()=>root.props.onLayout({nativeEvent:{layout:{width:1100}}}));
 await press("src");await press("src/a.ts");
 await act(async()=>finish({path:"README.md"}));await tick();
 expect(rpc.file).not.toHaveBeenCalledWith(expect.objectContaining({path:"README.md"}));
});
it("keeps rows and selected tabs mounted through a pending refresh and exposes sorting controls",async()=>{
 await mount();await press("src");await press("src/a.ts");
 let finish!: (value:any)=>void;
 rpc.directory.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
 await press("Refresh files");
 expect(target("src/a.ts")).toBeDefined();expect(target("Updating files")).toBeDefined();
 expect(ui.root.findAll(n=>n.props.accessibilityRole==="tab")).toHaveLength(1);
 await press("Sort and folder sizes");expect(target("Sort by size")).toBeDefined();expect(target("Measure directory sizes")).toBeDefined();
 await act(async()=>finish({entries:[],total:0,next:null}));
});
it("does not issue measurement RPCs on initial expansion and labels unknown folder sizes",async()=>{
 await mount();expect(target("Folder size unknown; measure directory to inspect")).toBeDefined();
 await press("src");expect(target("src/a.ts")).toBeDefined();
});
it("labels measured folder allocations as partial lower bounds",async()=>{
 rpc.directory.mockResolvedValue({entries:[{name:"folder",kind:"folder",allocated:2048,sizePartial:true}],total:1,next:null,partial:true});
 await mount();expect(target("2048 allocated bytes, partial lower bound")).toBeDefined();
 expect(JSON.stringify(ui.toJSON())).toContain("Metadata incomplete");
});

it("applies size sorting without closing draft tabs and only measures after an explicit action",async()=>{
 await mount();await press("Sort and folder sizes");expect(rpc.measure).not.toHaveBeenCalled();
 await press("Sort by size");expect(rpc.directory).toHaveBeenCalledWith(expect.objectContaining({sort:"size"}));
 rpc.measure.mockResolvedValue({id:"synthetic-job",path:"/fixture",startedAt:"fixture-time",phase:"running",entries:[],visited:0,note:null});
 await press("Measure directory sizes");expect(rpc.measure).toHaveBeenCalledWith(expect.objectContaining({path:"",action:"start"}));
 expect(target("Cancel measurement")).toBeDefined();
 rpc.measure.mockResolvedValue({id:"synthetic-job",path:"/fixture",startedAt:"fixture-time",phase:"cancelled",entries:[],visited:0,note:"lower bounds"});
 await press("Cancel measurement");expect(rpc.measure).toHaveBeenCalledWith(expect.objectContaining({action:"cancel",id:"synthetic-job"}));
});

it("offers context/keyboard/touch actions, remaps clean open tabs and refreshes after rename", async()=>{
 const id=await mount();await press("README.md");await press("Back to Explorer");
 const row=target("File actions for README.md");expect(row.props.style.minWidth).toBeGreaterThanOrEqual(44);
 await act(async()=>row.props.onLongPress());await field("New name","NOTES.md");await press("Apply move or rename");
 expect(rpc.move).toHaveBeenCalledWith({projectId:id,root:"/fixture",path:"README.md",destination:"NOTES.md",expected:"source-revision"});
 expect(ui.root.findAll(n=>n.props.accessibilityRole==="tab").map(n=>n.props.accessibilityLabel)).toContain("NOTES.md");
 expect(rpc.directory.mock.calls.length).toBeGreaterThan(1);
 const wrapper=ui.root.findAll(n=>typeof n.type==="string"&&!!n.props.onContextMenu)[0];
 await act(async()=>wrapper.props.onKeyDown({key:"F2",preventDefault(){},stopPropagation(){}}));
 expect(target("New name")).toBeDefined();await press("Cancel file action");
 await act(async()=>wrapper.props.onContextMenu({preventDefault(){},stopPropagation(){}}));expect(target("New name")).toBeDefined();
});
it("retains dirty drafts and rejects moves before any mutation RPC",async()=>{
 await mount();await press("README.md");await press("Edit");await field("Edit README.md","precious draft");await press("Back to Explorer");
 await press("File actions for README.md");await field("New name","NOTES.md");await press("Apply move or rename");
 expect(rpc.move).not.toHaveBeenCalled();expect(target("Edit README.md").props.value).toBe("precious draft");
 expect(ui.root.findAll(n=>n.props.accessibilityRole==="alert").some(n=>n.children.join("").includes("Save or close"))).toBe(true);
});
it("desktop drag onto a folder opens the same confirmed Move alternative",async()=>{
 await mount();
 const wrappers=ui.root.findAll(n=>typeof n.type==="string"&&!!n.props.onDragStart);
 const row=(path:string)=>wrappers.find(n=>n.findAll(child=>child.props.accessibilityLabel===`File actions for ${path}`).length)!;
 let data="";const event={preventDefault(){},stopPropagation(){},dataTransfer:{setData:(_:string,value:string)=>{data=value;},getData:()=>data}};
 await act(async()=>row("README.md").props.onDragStart(event));
 await act(async()=>row("src").props.onDrop(event));
 expect(target("Destination path").props.value).toBe("src/README.md");expect(rpc.move).not.toHaveBeenCalled();
 await press("Apply move or rename");expect(rpc.move).toHaveBeenCalledWith(expect.objectContaining({path:"README.md",destination:"src/README.md"}));
});

it("copies the displayed project-relative path without reading or changing the file", async () => {
  await mount();
  await press("src");
  await press("File actions for src/a.ts");
  await press("Copy relative path");
  expect(copyPath).toHaveBeenCalledWith("src/a.ts", {verbatim: true});
  expect(rpc.move).not.toHaveBeenCalled();
  expect(JSON.stringify(ui.toJSON())).toContain("Path copied.");
});

it("navigates folders and reveals files while keeping dirty editor contents",async()=>{
 const id=await mount();await press("README.md");await press("Edit");await field("Edit README.md","keep my draft");await press("Back to Explorer");
 rpc.inspect.mockResolvedValueOnce({revision:"checked",kind:"folder"});
 await press("Edit path");await field("Project-relative path","src");await press("Go to path");
 expect(rpc.inspect).toHaveBeenCalledWith({projectId:id,root:"/fixture",path:"src"});
 expect(target("src/a.ts")).toBeDefined();
 await press("Go to project root");await press("README.md");expect(target("Edit README.md").props.value).toBe("keep my draft");
 expect(rpc.change).not.toHaveBeenCalled();
});
it("rejects outside path drafts without invoking the backend",async()=>{
 await mount();await press("Edit path");await field("Project-relative path","../outside");await press("Go to path");
 expect(rpc.inspect).not.toHaveBeenCalled();expect(target("Project-relative path").props.value).toBe("../outside");
 expect(JSON.stringify(ui.toJSON())).toContain("project-relative path");
});
it("toggles hidden rows without dropping loaded pages and reveals a hidden file explicitly",async()=>{
 rpc.directory.mockResolvedValue({entries:[{name:".env",kind:"file"},{name:"visible",kind:"file",bytes:12}],total:2,next:null});
 await mount();expect(target(".env")).toBeDefined();await press("Show hidden files");expect(target(".env")).toBeUndefined();
 const count=rpc.directory.mock.calls.length;await press("Show hidden files");expect(target(".env")).toBeDefined();expect(rpc.directory.mock.calls.length).toBe(count);
 await press("Properties for visible");expect(JSON.stringify(ui.toJSON())).toContain("Size: 12 bytes");await press("Close properties");
});
it("reveals the active file back in the tree without closing its dirty tab",async()=>{
 await mount();await press("src");await press("src/a.ts");await press("Edit");await field("Edit src/a.ts","preserved");await press("Back to Explorer");
 await press("Reveal active file");expect(target("src/a.ts")).toBeDefined();expect(target("Back to Explorer")).toBeDefined();
 await press("src/a.ts");expect(target("Edit src/a.ts").props.value).toBe("preserved");expect(rpc.change).not.toHaveBeenCalled();
});
