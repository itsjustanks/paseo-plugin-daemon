import { request, type IncomingHttpHeaders } from "node:http";
import type { Gate } from "../server/gate";

export function callGate(gate: Gate, path = "/", headers: IncomingHttpHeaders = {}, method = "GET", body?: string) {
  return new Promise<{ status: number; headers: IncomingHttpHeaders; body: string }>((resolve, reject) => {
    const req = request({ hostname: "127.0.0.1", port: gate.port, path, method, headers: { host: "fixture.example", ...headers } }, (res) => {
      const chunks: Buffer[] = []; res.on("data", (data) => chunks.push(data));
      res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.on("error", reject); req.end(body);
  });
}
