import { createConnection } from "node:net";
import { isAbsolute } from "node:path";

/** One connection per operation; never retry an uncertain request or collection. */
export function brokerCall(path: string, request: object): Promise<unknown> {
  if (
    !isAbsolute(path) ||
    path.includes("\0") ||
    Buffer.byteLength(path) > 1024
  )
    return Promise.reject(Error("Secrets broker unavailable."));
  return new Promise((resolve, reject) => {
    const socket = createConnection(path);
    let data = Buffer.alloc(0),
      settled = false;
    const finish = (result?: unknown) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (result === undefined)
        reject(
          Error("Secrets broker unavailable. No automatic retry was made.")
        );
      else resolve(result);
    };
    socket.setTimeout(5000, () => finish());
    socket.on("error", () => finish());
    socket.on("end", () => finish());
    socket.on("connect", () => socket.write(JSON.stringify(request) + "\n"));
    socket.on("data", (chunk) => {
      data = Buffer.concat([data, chunk]);
      if (data.length > 131072) return finish();
      const end = data.indexOf(10);
      if (end < 0) return;
      try {
        finish(JSON.parse(data.subarray(0, end).toString("utf8")));
      } catch {
        finish();
      }
    });
  });
}
