import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const presetName = z.string().trim().min(1).max(64);
export const resources = z.object({ cpu: z.number().min(0.125).max(128), memoryMiB: z.number().int().min(128).max(1048576) });
export const sizes = { Light: { cpu: 2, memoryMiB: 4096 }, Typecheck: { cpu: 4, memoryMiB: 16384 }, Build: { cpu: 4, memoryMiB: 32768 } } as const;

// Modal's SDK builds layers from one registry base; it has no local Docker build context.
export function dockerLayers(source: string) {
  const lines = source.split(/\r?\n/).filter(line => !/^\s*#/.test(line)).join("\n")
    .replace(/\\\r?\n/g, " ").split("\n").map(line => line.trim()).filter(Boolean);
  const base = /^FROM\s+([^\s$]+)$/i.exec(lines.shift() ?? "")?.[1];
  if (!base || lines.some(line => !/^(RUN|ENV|ARG|LABEL|WORKDIR|USER|SHELL|ENTRYPOINT|CMD|EXPOSE|VOLUME|STOPSIGNAL|HEALTHCHECK)\s+/i.test(line))) return null;
  return { base, commands: lines };
}
const imageSource = z.string().trim().min(1).max(32768).refine(s => /^im-[a-zA-Z0-9]+$/.test(s) || !!dockerLayers(s),
  "Enter a Modal image ID or a single-stage Dockerfile starting with FROM. Use RUN for remote dependencies.");
export const idleChoices = [0, 15, 30, 60] as const;
const idleMinutes = z.literal(idleChoices).optional();
export const launchSpec = resources.extend({ idleMinutes, app: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$/), imageName: presetName, source: imageSource });
export const modalPreferences = z.object({
  idleMinutes, app: launchSpec.shape.app, defaultSize: presetName, defaultImage: presetName,
  sizes: z.array(resources.extend({ name: presetName })).min(1).max(32),
  images: z.array(z.object({ name: presetName, source: imageSource })).min(1).max(32),
}).refine(p => [p.sizes, p.images].every(list => new Set(list.map(x => x.name)).size === list.length)
  && p.sizes.some(x => x.name === p.defaultSize) && p.images.some(x => x.name === p.defaultImage),
  "Use unique names and select an existing default size and image.");
export type ModalPreferences = z.infer<typeof modalPreferences>;
export const defaults: ModalPreferences = { app: "paseo-tools-sandboxes", defaultSize: "Light", defaultImage: "Node 22",
  sizes: Object.entries(sizes).map(([name, r]) => ({ name, ...r })), images: [{ name: "Node 22", source: "FROM node:22-bookworm" }] };
export const modalTokens = z.object({ tokenId: z.string().trim().min(1).max(512), tokenSecret: z.string().trim().min(1).max(1024) });
export type ModalTokens = z.infer<typeof modalTokens>;
const revision = z.string().nullable();
const snapshot = z.object({ revision, prefs: modalPreferences });
export const modalSetup = defineRpc({ name: "daemon-link.modal.setup", input: z.object({}), output: snapshot.extend({ tokenRevision: revision }) });
export const saveModalPreferences = defineRpc({ name: "daemon-link.modal.preferences", input: snapshot, output: snapshot });
export const setModalAccount = defineRpc({ name: "daemon-link.modal.account", input: z.object({ revision, tokens: modalTokens.nullable() }),
  output: z.object({ tokenRevision: revision }) });

export const modalChoices = defineRpc({ name: "daemon-link.modal.choices", input: z.object({}), output: z.object({
  sizes: z.array(resources.extend({ name: presetName })),
  images: z.array(presetName), defaultSize: presetName, defaultImage: presetName,
}) });
