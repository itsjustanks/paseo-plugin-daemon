import { useAgent, useRpc, type PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { ScrollView, View } from "react-native";
import { chatCheckout, compareCheckouts, peerCheckout, type Checkout } from "../shared/machine-checkout";
import { PageHeading } from "./page-heading";
import { readMachine } from "../shared/thread-machine";
import { Button, Card, Fact, Meta, Note, Row, SPACE } from "./kit";

const column = { flexBasis: 345, flexGrow: 1, minWidth: 0 };
type Theme = PluginAgentPanelProps["theme"];
function CheckoutDetails({ theme, checkout }: { theme: Theme; checkout: Checkout }) {
  return <>
    <Fact theme={theme} label="Folder" value={checkout.directory} />
    {checkout.state === "git" ? <>
      <Fact theme={theme} label="Branch" value={checkout.branch ?? "Detached HEAD"} />
      <Fact theme={theme} label="Commit" value={checkout.commit?.slice(0, 12) ?? "No commits yet"} />
      <Fact theme={theme} label="Working tree" value={checkout.tracked || checkout.untracked
        ? checkout.tracked + " tracked changes · " + checkout.untracked + " untracked entries" : "Clean"} />
    </> : <Meta theme={theme}>{checkout.state === "folder" ? "This folder is outside a Git repository." : "Git status is unavailable for this folder."}</Meta>}
    {!!checkout.setupFiles?.length && <Fact theme={theme} label="Setup files" value={checkout.setupFiles.join(", ")} />}
  </>;
}

export function MachineSetup({ theme, layout, host, agentId, openCopy, openModal }: PluginAgentPanelProps & {
  openCopy(): void; openModal(): void;
}) {
  const metadata = useAgent(agentId, agent => "metadata" in agent ? agent.metadata as Record<string, unknown> : null);
  let selection;
  try { selection = metadata && readMachine(metadata); } catch { selection = undefined; }
  const peer = selection && "serverId" in selection ? selection : null;
  const modal = selection && "kind" in selection ? selection : null;
  const sourceRead = useRpc(chatCheckout), peerRead = useRpc(peerCheckout);
  const source = useQuery({ queryKey: ["daemon-link", host.id, "chat-checkout", agentId],
    queryFn: () => sourceRead({ agentId }), retry: false });
  const destination = useQuery({ queryKey: ["daemon-link", host.id, "peer-checkout", peer?.serverId, peer?.workspace?.id],
    enabled: !!peer?.workspace, retry: false,
    queryFn: () => peerRead({ serverId: peer!.serverId, workspaceId: peer!.workspace!.id }) });
  const refresh = () => {
    void source.refetch();
    if (peer?.workspace) void destination.refetch();
  };
  return <ScrollView contentContainerStyle={{ padding: SPACE.card, alignItems: "center" }}>
    <View style={{ width: "100%", maxWidth: 1000, gap: SPACE.md }}>
      <PageHeading title="Workspace checkouts" panel compact={layout.compact}
        colors={{ fg: theme.colors.foreground, muted: theme.colors.foregroundMuted, border: theme.colors.border }}
        caption={peer?.workspace && source.data && destination.data && !source.isError && !destination.isError
          ? compareCheckouts(source.data, destination.data) : undefined}
        action={<Button theme={theme} label="Refresh" accessibilityLabel="Refresh checkouts" icon="RefreshCw"
          busy={source.isFetching || destination.isFetching} onPress={refresh} />} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: SPACE.md }}>
        <View style={column}>
          <Card flush theme={theme} title="This chat’s files" subtitle={host.label} icon="FolderGit2">
            {source.isError ? <Note theme={theme}>Couldn’t read the chat’s folder. Refresh to try again.</Note>
              : source.data ? <CheckoutDetails theme={theme} checkout={source.data} />
              : <Meta theme={theme}>Reading the chat’s checkout…</Meta>}
          </Card>
        </View>
        <View style={column}>
          {(!metadata || selection === undefined) ? <Note theme={theme}>Machine selection is unavailable. Check the Machine picker in this chat.</Note>
          : peer ? <Card flush theme={theme} title={peer.name} subtitle={peer.workspace?.name ?? "Choose a destination workspace"} icon="Monitor">
            <Meta theme={theme}>Commands run in the existing folder on this computer. Changes you make here stay here until you transfer them.</Meta>
            {!peer.workspace ? <Note theme={theme}>Choose Chat checkout beside the composer. This must be an existing workspace on the destination; selecting a machine does not create a project.</Note>
            : destination.isError ? <Note theme={theme}>Couldn’t read the destination. Check that it’s online, paired and running the current Tools plugin.</Note>
            : destination.data ? <>
              <CheckoutDetails theme={theme} checkout={destination.data} />
            </> : <Meta theme={theme}>Reading the destination checkout…</Meta>}
            <Meta theme={theme}>To copy committed files, share the project here, then receive it on the destination and select the new workspace. Dependencies and ignored files need separate setup.</Meta>
            <Row><Button theme={theme} label="Copy a project" icon="FolderSync" onPress={openCopy} /></Row>
          </Card>
          : modal ? <Card flush theme={theme} title="Modal worker" icon="Box">
            <Fact theme={theme} label="Size" value={modal.size ?? "Host default"} />
            <Fact theme={theme} label="Image" value={modal.image ?? "Host default"} />
            <Meta theme={theme}>Your next worker task stages the required files from this chat, verifies the upload and runs the repository’s setup. Include any local edits the task needs in your request.</Meta>
            <Note theme={theme}>Choosing Modal starts no compute. A build or test request can start a billed worker.</Note>
            <Row><Button theme={theme} label="Worker preferences" onPress={openModal} /></Row>
          </Card>
          : <Card flush theme={theme} title="Run on this machine" icon="Monitor">
            <Meta theme={theme}>Commands use this chat’s folder, including saved local edits and untracked files. Existing dependencies are available in place.</Meta>
          </Card>}
        </View>
      </View>
    </View>
  </ScrollView>;
}
