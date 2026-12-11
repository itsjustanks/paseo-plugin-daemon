import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { constants } from "node:fs";
import { open, type FileHandle } from "node:fs/promises";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { compareImageRpc, COMPARE_MAX_DIMENSION, COMPARE_MAX_IMAGE_BYTES, COMPARE_MAX_PIXELS } from "../shared/visual-compare";

// Matches the installed GenUI server/data-source.ts agentStorageDir() binding.
// Read chat storage only; never fall back to workspace or general temporary files.
const STORAGE_ROOT = "/tmp/opencode/genui-storage";
const REFUSAL = "Comparison image unavailable or unsupported.";

function dimensions(data: Buffer, png: boolean): [number, number] {
  if (png) {
    if (data.length < 45 || !data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) ||
        data.readUInt32BE(8) !== 13 || data.toString("ascii", 12, 16) !== "IHDR") throw Error();
    let offset = 8, pixels = false, ended = false;
    while (offset + 12 <= data.length) {
      const length = data.readUInt32BE(offset), type = data.toString("ascii", offset + 4, offset + 8);
      if (offset + 12 + length > data.length) throw Error();
      if (type === "IDAT" && length > 0) pixels = true;
      offset += 12 + length;
      if (type === "IEND") { ended = length === 0 && offset === data.length; break; }
    }
    if (!pixels || !ended) throw Error();
    return [data.readUInt32BE(16), data.readUInt32BE(20)];
  }
  if (data.length < 4 || data.readUInt16BE(0) !== 0xffd8 || data.readUInt16BE(data.length - 2) !== 0xffd9) throw Error();
  let offset = 2, size: [number, number] | undefined;
  while (offset + 4 <= data.length) {
    if (data[offset++] !== 0xff) throw Error();
    while (data[offset] === 0xff) offset++;
    const marker = data[offset++];
    const length = data.readUInt16BE(offset);
    if (length < 2 || offset + length > data.length) throw Error();
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (size || length < 8) throw Error();
      const components = data[offset + 7];
      if (![1, 3, 4].includes(components) || length !== 8 + 3 * components || data[offset + 2] !== 8) throw Error();
      size = [data.readUInt16BE(offset + 5), data.readUInt16BE(offset + 3)];
    }
    if (marker === 0xda) { if (!size || length < 6 || offset + length >= data.length - 2) throw Error(); return size; }
    offset += length;
  }
  throw Error();
}

// Darwin /dev/fd cannot traverse directories. Python's os.open(dir_fd=...) uses openat.
// Only the system-managed /tmp -> /private/tmp alias is accepted; all components
// below the canonical anchor, including opencode/genui-storage, must be real dirs.
export const DARWIN_READ_IMAGE = `
import os, sys
root, agent, relative, cap = sys.argv[1:]
cap = int(cap)
if root == "/tmp/opencode/genui-storage":
    if os.path.realpath("/tmp") != "/private/tmp": raise ValueError()
    root = "/private/tmp/opencode/genui-storage"
fds = []
try:
    fd = os.open("/", os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    fds.append(fd)
    parts = root[1:].split("/") + [agent] + relative.split("/")
    for part in parts[:-1]:
        fd = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
        fds.append(fd)
    fd = os.open(parts[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
    fds.append(fd)
    import stat
    info = os.fstat(fd)
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or not 0 < info.st_size <= cap: raise ValueError()
    data = bytearray()
    while len(data) <= cap:
        chunk = os.read(fd, min(65536, cap + 1 - len(data)))
        if not chunk: break
        data.extend(chunk)
    if len(data) != info.st_size: raise ValueError()
    sys.stdout.buffer.write(data)
finally:
    for fd in reversed(fds): os.close(fd)
`;

/** Linux host binding: anchor every component to an open directory, refusing all symlinks. */
async function readImage(root: string, agentId: string, relative: string): Promise<Buffer> {
  if (process.platform === "darwin") {
    const { stdout } = await promisify(execFile)("/usr/bin/python3", ["-c", DARWIN_READ_IMAGE, root, agentId, relative, String(COMPARE_MAX_IMAGE_BYTES)],
      { encoding: "buffer", maxBuffer: COMPARE_MAX_IMAGE_BYTES + 1, timeout: 5000 });
    return stdout;
  }
  if (process.platform !== "linux") throw Error();
  const handles: FileHandle[] = [];
  try {
    let directory = await open("/", constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
    handles.push(directory);
    for (const part of [...root.slice(1).split("/"), agentId, ...relative.split("/").slice(0, -1)]) {
      directory = await open(`/proc/self/fd/${directory.fd}/${part}`, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
      handles.push(directory);
    }
    const file = await open(`/proc/self/fd/${directory.fd}/${relative.split("/").at(-1)}`, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    handles.push(file);
    const info = await file.stat();
    if (!info.isFile() || info.nlink !== 1 || info.size < 1 || info.size > COMPARE_MAX_IMAGE_BYTES) throw Error();
    // Bounded even if a writer grows the file after stat.
    const data = Buffer.alloc(COMPARE_MAX_IMAGE_BYTES + 1);
    let used = 0;
    while (used < data.length) {
      const { bytesRead } = await file.read(data, used, data.length - used, null);
      if (!bytesRead) break;
      used += bytesRead;
    }
    if (used !== info.size) throw Error();
    return data.subarray(0, used);
  } finally {
    for (const handle of handles.reverse()) await handle.close().catch(() => undefined);
  }
}

/** Root override is for synthetic tests only; the RPC always uses the installed binding. */
export async function loadComparisonImage(input: unknown, root = STORAGE_ROOT): Promise<{ uri: string }> {
  try {
    const { agentId, path } = compareImageRpc.input.parse(input);
    const data = await readImage(root, agentId, path);
    const png = /\.png$/i.test(path);
    const [width, height] = dimensions(data, png);
    if (!width || !height || width > COMPARE_MAX_DIMENSION || height > COMPARE_MAX_DIMENSION || width * height > COMPARE_MAX_PIXELS) throw Error();
    return { uri: `data:image/${png ? "png" : "jpeg"};base64,${data.toString("base64")}` };
  } catch { throw Error(REFUSAL); }
}

export function registerVisualCompare(server: PluginServerContext) {
  server.handle(compareImageRpc, input => loadComparisonImage(input));
}

export function fingerprintImage({ uri }: { uri: string }) {
  return { uri, hash: createHash("sha256").update(uri).digest("hex") };
}
