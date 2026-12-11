import type { PluginServerContext } from "@getpaseo/plugin/server";
declare function start(server: PluginServerContext): () => Promise<void>;
export default start;
