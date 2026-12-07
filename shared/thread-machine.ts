import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const machineKey = "daemon-link.threadMachine";
export const workerKey = "daemon-link.machineWorker";
const id = z.string().min(1).max(200);
const label = z.string().min(1).max(300);
export const machineTarget = z.object({
  serverId: id, name: label,
  workspace: z.object({ id, name: label }).nullable(),
});
export type MachineTarget = z.infer<typeof machineTarget>;

// A damaged remote preference must never become permission to execute locally.
export function readMachine(metadata: Record<string, unknown>): MachineTarget | null {
  const value = metadata[machineKey];
  if (value == null) return null;
  const result = machineTarget.safeParse(value);
  if (!result.success) throw Error("Choose the Machine again in this chat.");
  return result.data;
}

export const machineWorkspaces = defineRpc({
  name: "daemon-link.machine-workspaces",
  input: z.object({ serverId: id }),
  output: z.array(z.object({ id, name: label, directory: z.string() })),
});
