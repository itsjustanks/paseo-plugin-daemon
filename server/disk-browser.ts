import { lstat, opendir, realpath } from "node:fs/promises";
import type { Dir } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, parse, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { DISK_BROWSER_LIMITS as limits, type BrowserEntry, type BrowserJob } from "../shared/disk-browser";
const code = (error: unknown) => (error as { code?: string }).code ?? "Unavailable";
export const largestFirst = (entries: BrowserEntry[]) => [...entries].sort((a, b) => b.allocated - a.allocated || a.name.localeCompare(b.name));

/** Metadata only. Reject symlink path components; a renamed/replaced path can still race an OS lookup. */
async function directory(path: string) {
  if (!isAbsolute(path)) throw new Error("Choose an absolute directory path.");
  const normalized = resolve(path);
  const canonical = await realpath(normalized);
  if (canonical !== normalized) throw new Error("Symlink paths are not browsed. Choose the canonical directory directly.");
  const stat = await lstat(canonical);
  if (!stat.isDirectory()) throw new Error("Choose a directory.");
  return { path: canonical, device: stat.dev };
}
async function entry(path: string): Promise<BrowserEntry> {
  try {
    const stat = await lstat(path);
    const kind = stat.isSymbolicLink() ? "symlink" : stat.isDirectory() ? "directory" : stat.isFile() ? "file" : "other";
    return { name: basename(path) || path, path, kind,
      allocated: Math.max(0, stat.blocks * 512), measured: kind !== "directory", partial: false, note: kind === "directory" ? "Directory metadata only; contents not measured" : kind === "symlink" ? "Link allocation only; never followed" : null };
  } catch (error) { return { name: path.split(/[\\/]/).pop()!, path, kind: "unavailable", allocated: 0, measured: false, partial: true, note: code(error) }; }
}
export type DiskBrowserPlaces = {home:string;paseoHome:string;temporary:string};
export async function diskInspectionRoots(places:DiskBrowserPlaces) {
  const {home,paseoHome,temporary}=places;
  const choices=[
    ["Filesystem root",parse(home).root,"Explicit directory inspection; measurement is bounded."],
    ["Home",home,"Personal files are inspect-only."],
    ["Temporary files",temporary,"Temporary does not mean disposable; inspect before using the owning tool."],
    ["Persistent temporary files","/var/tmp","Files may be in use or contain unsaved work; inspect only."],
    ["BB thread histories",join(home,".bb/thread-storage"),"Thread histories and artifacts are user data; inspect only."],
    ["Paseo histories",join(paseoHome,"agents"),"Conversation history is user data; inspect only."],
    ["Claude histories",join(home,".claude/projects"),"Provider-owned history; no generic deletion."],
    ["Codex histories",join(home,".codex/sessions"),"Provider-owned history; no generic deletion."],
    ["Paseo worktrees",join(paseoHome,"worktrees"),"Whole worktrees require the owner’s lifecycle cleanup. Only eligible build caches use reclaim below."],
    ["BB managed worktrees",join(home,".bb/plugins/environment-git-worktree/host-data/worktrees"),"Use BB’s owning cleanup workflow for whole worktrees; source and Git state remain protected."],
  ];
  const result=[];
  for(const [label,path,note] of choices)try{const actual=await realpath(path!);if((await lstat(actual)).isDirectory())result.push({label:label!,path:actual,note:note!,policy:"inspection" as const});}catch{/* A missing shortcut grants no permission. */}
  return result;
}
export function createDiskBrowser(testLimits: Partial<Record<keyof typeof limits, number>> = {}) {
  const bounds = { ...limits, ...testLimits };
  let job: BrowserJob | null = null, busy = false, stop = false;
  const snapshot = () => { if (!job) throw new Error("No measurement in this plugin session."); return { ...job, entries: largestFirst(job.entries.map(row => ({ ...row }))) }; };
  async function roots() {
    return diskInspectionRoots({home:homedir(),paseoHome:resolve(process.env.PASEO_HOME || join(homedir(),".paseo")),temporary:tmpdir()});
  }
  async function list(path: string, offset = 0) {
    const target = await directory(path), entries: BrowserEntry[] = [];
    const handle = await opendir(target.path);
    const deadline = Date.now() + 2000;
    let partial = offset > 0, position = 0, nextOffset: number | null = null;
    try {
      for (;;) {
        if (Date.now() >= deadline) { partial = true; break; }
        const child = await handle.read();
        if (!child) break;
        if (position++ < offset) continue;
        if (entries.length >= bounds.rows) { partial = true; nextOffset = offset + entries.length <= 10000 ? offset + entries.length : null; break; }
        entries.push(await entry(join(target.path, child.name)));
      }
    } finally { await handle.close(); }
    return { path: target.path, parent: dirname(target.path) === target.path ? null : dirname(target.path), entries: largestFirst(entries), nextOffset, partial,
      note: partial ? "Page of up to 100 entries / 2-second listing cap. Largest among this page only; pages use filesystem order. Exact paths remain browseable." : "Allocated file/link bytes; folders show metadata only until explicitly measured." };
  }
  function status(id: string) { if (job?.id !== id) throw new Error("Measurement is no longer available; start a new one."); return snapshot(); }
  function cancel(id: string) { status(id); stop = true; if (busy) { job!.phase = "cancelled"; job!.note = "Cancelled; totals are lower bounds. Pending filesystem IO may still settle."; } return snapshot(); }
  async function measure(path: string) {
    if (busy) throw new Error("One measurement at a time; cancel or wait for the current measurement.");
    busy = true; stop = false;
    try {
      const target = await directory(path);
      job = { id: randomUUID(), path: target.path, startedAt: new Date().toISOString(), phase: "running", entries: [], visited: 0, note: null };
      void run(target).catch(error => { if (job!.phase !== "cancelled") { job!.phase = "partial"; job!.note = code(error); } }).finally(() => { busy = false; });
      return snapshot();
    } catch (error) { busy = false; throw error; }
  }
  async function run(target: { path: string; device: number }) {
    const deadline = Date.now() + bounds.milliseconds;
    const timer = setTimeout(() => { stop = true; if (job!.phase === "running") { job!.phase = "partial"; job!.note = "5-second deadline reached; pending filesystem IO may still settle."; } }, bounds.milliseconds);
    const handles = new Set<Dir>();
    const seen = new Set<string>();
    type Branch = { row: BrowserEntry; queue: { path: string; depth: number }[]; cursor?: Dir; depth: number; done: boolean };
    const branches: Branch[] = [];
    const halted = () => stop || Date.now() >= deadline || job!.visited >= bounds.entries;
    async function count(path: string, row: BrowserEntry, depth: number, queue: Branch["queue"]) {
      if (halted()) return;
      job!.visited++;
      try {
        const stat = await lstat(path);
        if (halted()) { row.partial = true; return; }
        if (stat.dev !== target.device) { row.partial = true; row.note = "Other filesystem skipped; browse it explicitly to measure it."; return; }
        const identity = `${stat.dev}:${stat.ino}`;
        if (seen.has(identity)) return; // Hard links assigned once, to the first branch visited.
        seen.add(identity);
        row.allocated += Math.max(0, stat.blocks * 512);
        if (stat.isDirectory() && !stat.isSymbolicLink()) {
          if (depth >= bounds.depth) { row.partial = true; row.note = "Depth limit reached"; }
          else queue.push({ path, depth });
        }
      } catch (error) { row.partial = true; row.note = code(error); }
    }
    try {
      const root = await opendir(target.path); handles.add(root);
      while (!halted()) {
        const child = await root.read(); if (!child || halted()) break;
        if (branches.length >= bounds.rows) { job!.note = "Root listing capped at 100 entries; unlisted entries are not measured."; break; }
        const row = await entry(join(target.path, child.name)); row.allocated = 0; row.measured = false; if (row.kind === "directory") row.note = null;
        job!.entries.push(row);
        const branch: Branch = { row, queue: [], depth: 0, done: false };
        await count(row.path, row, 1, branch.queue); branches.push(branch);
      }
      await root.close(); handles.delete(root);
      // Each root entry gets one metadata step per round; a large first directory cannot consume the whole budget.
      while (!halted() && branches.some(branch => !branch.done)) {
        for (const branch of branches) {
          if (halted()) break;
          if (branch.done) continue;
          if (!branch.cursor) {
            const next = branch.queue.shift();
            if (!next) { branch.done = true; branch.row.measured = true; if (!branch.row.partial) branch.row.note = null; continue; }
            try { const checked = await directory(next.path); if (checked.device !== target.device) { branch.row.partial = true; branch.row.note = "Other filesystem skipped"; continue; } if (halted()) break; branch.cursor = await opendir(checked.path); handles.add(branch.cursor); branch.depth = next.depth; }
            catch (error) { branch.row.partial = true; branch.row.note = code(error); continue; }
          }
          try {
            const child = await branch.cursor.read();
            if (halted()) break;
            if (child) await count(join(branch.cursor.path, child.name), branch.row, branch.depth + 1, branch.queue);
            else { await branch.cursor.close(); handles.delete(branch.cursor); branch.cursor = undefined; }
          } catch (error) { branch.row.partial = true; branch.row.note = code(error); if (branch.cursor) { await branch.cursor.close().catch(() => {}); handles.delete(branch.cursor); branch.cursor = undefined; } }
        }
      }
      for (const branch of branches) if (!branch.done) { branch.row.partial = true; branch.row.note ??= "Measurement stopped before this branch finished"; }
      if (job!.phase === "running") job!.phase = halted() || job!.note || job!.entries.some(row => row.partial) ? "partial" : "complete";
      if (job!.phase === "partial") job!.note ??= "Entry, depth, access or filesystem bound reached; totals are lower bounds.";
    } finally {
      clearTimeout(timer);
      await Promise.all([...handles].map(handle => handle.close().catch(() => {})));
    }
  }
  return { roots, list, measure, status, cancel, close() { stop = true; } };
}
