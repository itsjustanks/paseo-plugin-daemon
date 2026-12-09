import type { PluginClientContext } from "@getpaseo/plugin/client";
import * as sdk from "@getpaseo/plugin/client";
import * as ui from "@getpaseo/plugin/client/ui";
import type { ComponentType } from "react";

type Composer = { context: string };
type AgentRef = { id: string; hostId: string };
type Agent = { workspace: { id: string } };
type AgentGroups = readonly { key: string; items: readonly AgentRef[] }[];
type Access = (selector: { focused: true } | { agentId: string }) => readonly Composer[];
type ComposerProps = { host: { id: string } };
type ActionProps = { title: string; icon: string; onPress(): Promise<void> };

const hooks = sdk as unknown as {
  useComposer?: () => Composer;
  useAgents?: (query: { groupBy(agent: Agent): readonly string[] }) => AgentGroups;
};
const native = ui as unknown as { Action?: ComponentType<ActionProps> };
const agentQuery = { groupBy: (agent: Agent) => [agent.workspace.id] };

export function registerComposerTools(
  input: PluginClientContext,
  open: (workspaceId: string, agentId: string) => void,
) {
  const client = input as unknown as {
    addComposerItem?: (item: { id: string; Component: ComponentType<ComposerProps> }) => () => void;
    composers?: Access;
  };
  if (!client.addComposerItem || !client.composers ||
      !("useComposer" in sdk) || !("useAgents" in sdk) || !("Action" in ui) ||
      !hooks.useComposer || !hooks.useAgents || !native.Action) return;

  const Action = native.Action;
  let disposed = false;
  const remove = client.addComposerItem({
    id: "connector-tools",
    Component({ host }) {
      const composer = hooks.useComposer!();
      const groups = hooks.useAgents!(agentQuery);
      if (composer.context !== "agent") return null;
      return <Action title="Tools" icon="Wrench" onPress={async () => {
        if (disposed || client.composers!({ focused: true })[0] !== composer) {
          throw Error("Focus this chat again to open its tools.");
        }
        // Composer items have no agent ID prop. Match the exact public snapshot
        // against the same-host agents before opening an agent-scoped panel.
        for (const { key: workspaceId, items } of groups) {
          const match = items.find(ref => ref.hostId === host.id && client.composers!({ agentId: ref.id })[0] === composer);
          if (match) { open(workspaceId, match.id); return; }
        }
        throw Error("This chat’s connector panel is unavailable.");
      }} />;
    },
  });
  return () => {
    if (disposed) return;
    disposed = true;
    remove();
  };
}
