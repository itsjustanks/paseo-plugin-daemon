import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const superpowersSetupSettings = defineSettings({
  id: "superpowers-setup",
  scope: "host",
  version: 1,
  schema: z.object({ outcome: z.enum(["pending", "skipped", "completed"]).default("pending") }),
});

export type SetupOutcome = Exclude<z.output<typeof superpowersSetupSettings.schema>["outcome"], "pending">;
export type SetupDestination = "projects" | "daemon-link" | "plugins" | "env-catalog";

export const setupSteps: ReadonlyArray<{
  title: string;
  description: string;
  icon: string;
  action: string;
  destination: SetupDestination;
}> = [
  {
    title: "Find your projects",
    description: "Browse the projects and checkouts on this host. Open a project to find its workspaces, files and project actions.",
    icon: "Folders",
    action: "Open Projects",
    destination: "projects",
  },
  {
    title: "See what’s running",
    description: "Tools brings together host health, processes, storage and machines. Use Overview for a quick check, then open the section you need.",
    icon: "Activity",
    action: "Open Tools",
    destination: "daemon-link",
  },
  {
    title: "Find skills and connectors",
    description: "Use Plugins to browse skills, connectors and AI plugins. Open an item to see what’s available and review its setup options.",
    icon: "Puzzle",
    action: "Open Plugins",
    destination: "plugins",
  },
  {
    title: "Manage credentials",
    description: "Secrets is this host’s encrypted vault for API keys, SSH and file-transfer accounts, and site logins.",
    icon: "KeyRound",
    action: "Open Secrets",
    destination: "env-catalog",
  },
];
