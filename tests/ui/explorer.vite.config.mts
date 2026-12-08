import base from "./vite.config.mts";
import { fileURLToPath } from "node:url";
export default { ...base, cacheDir: fileURLToPath(new URL("../../.explorer-vite", import.meta.url)),
  resolve: { alias: base.resolve!.alias.map((item: any) => item.replacement.endsWith("/plugin.tsx") ? { ...item, replacement: fileURLToPath(new URL("./explorer-plugin.tsx", import.meta.url)) } : item) },
  server: { host: "127.0.0.1", port: 43241, strictPort: true } };
