import React, { useState } from "react";
import { Linking, Text, View, type LayoutChangeEvent } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { openSkillEditor } from "./memories/skills-nav";
import type { Fold, TabId } from "../shared/tabs";
import { Accordion, AccordionItem, Button, Divider, Field, HostIcon, IconBadge, Link, Meta, RADIUS, Row, SectionTitle, SPACE, TYPE, tint, toneColor } from "./kit";
import { SetupGuideAction } from "./setup-guide";

type Theme = PluginTheme;
type Go = (tab: TabId, fold?: Fold) => void;

export interface SetupCheck { state: "ready" | "pending" | "optional" | "error"; title: string; detail: string }

/** Below this width the "How it works" steps stack top to bottom instead of left to right. */
const FLOW_STACK_WIDTH = 640;
const bold = { fontWeight: "700" } as const;

function useWidth(): [number | null, (event: LayoutChangeEvent) => void] {
  const [width, setWidth] = useState<number | null>(null);
  return [width, (event) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next !== width) setWidth(next);
  }];
}

function Part({ theme, title, icon, children }: { theme: Theme; title: string; icon: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: SPACE.row }}>
      <SectionTitle theme={theme} icon={icon}>{title}</SectionTitle>
      {children}
    </View>
  );
}

function WhatIs({ theme }: { theme: Theme }) {
  const body = { ...TYPE.body, color: theme.colors.foreground };
  return (
    <Part theme={theme} title="What is Hosts?" icon="Network">
      <Text style={body}>Hosts keeps an eye on the computer or container this Paseo daemon runs on: how much memory and CPU it uses, which heavy jobs are running, and whether the services it depends on still answer.</Text>
      <Text style={body}>It also opens the dev servers running here, in your browser or privately on your own computer, and can copy projects between paired hosts.</Text>
    </Part>
  );
}

const FLOW = [
  { icon: "Eye", title: "Your daemon watches", text: "Every 30 seconds it measures memory, CPU and running jobs, and checks the services you watch." },
  { icon: "TriangleAlert", title: "It spots trouble", text: "A job stuck at full CPU or eating memory, a disk filling up, a plugin that stopped answering, or a slow service." },
  { icon: "Hand", title: "You decide", text: "The sidebar dot and this page say what's wrong in plain words. Nothing is stopped without asking." },
  { icon: "ExternalLink", title: "Open what's running", text: "Each dev server opens in your browser with one press, or privately on your own computer." },
] as const;

function Arrow({ theme, down }: { theme: Theme; down: boolean }) {
  const glyph = HostIcon ? <HostIcon name={down ? "ArrowDown" : "ArrowRight"} size={20} color={theme.colors.foregroundMuted} /> : <Text style={{ ...TYPE.lead, color: theme.colors.foregroundMuted }}>{down ? "↓" : "→"}</Text>;
  return <View accessible={false} style={down ? { width: 48, alignItems: "center", paddingVertical: SPACE.hair } : { paddingTop: SPACE.md, width: 24, alignItems: "center" }}>{glyph}</View>;
}

function HowItWorks({ theme, compact }: { theme: Theme; compact: boolean }) {
  const [width, onLayout] = useWidth();
  const stacked = width === null ? compact : width < FLOW_STACK_WIDTH;
  return (
    <Part theme={theme} title="How it works" icon="Workflow">
      <View onLayout={onLayout} style={{ flexDirection: stacked ? "column" : "row", alignItems: stacked ? "stretch" : "flex-start" }}>
        {FLOW.map((step, index) => (
          <React.Fragment key={step.icon}>
            {index > 0 ? <Arrow theme={theme} down={stacked} /> : null}
            {stacked ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.row }}>
                <IconBadge theme={theme} name={step.icon} size={40} />
                <View style={{ flex: 1, gap: SPACE.hair }}>
                  <Text style={{ ...TYPE.item, color: theme.colors.foreground }}>{`${index + 1}. ${step.title}`}</Text>
                  <Text style={{ ...TYPE.body, color: theme.colors.foreground }}>{step.text}</Text>
                </View>
              </View>
            ) : (
              <View style={{ flex: 1, alignItems: "center", gap: SPACE.sm, paddingHorizontal: SPACE.xs }}>
                <IconBadge theme={theme} name={step.icon} size={44} />
                <Text style={{ ...TYPE.item, color: theme.colors.foreground, textAlign: "center" }}>{`${index + 1}. ${step.title}`}</Text>
                <Text style={{ ...TYPE.secondary, color: theme.colors.foreground, textAlign: "center" }}>{step.text}</Text>
              </View>
            )}
          </React.Fragment>
        ))}
      </View>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACE.row, padding: SPACE.row, borderRadius: RADIUS.control, backgroundColor: tint(theme.colors.accent, 0.07) ?? theme.colors.surface2 }}>
        {HostIcon ? <View style={{ paddingTop: SPACE.hair }}><HostIcon name="ShieldCheck" size={18} color={theme.colors.accent} /></View> : null}
        <Text style={{ ...TYPE.body, color: theme.colors.foreground, flex: 1 }}>
          <Text style={bold}>Safe by default.</Text>
          {" Nothing is published, paired or stopped until you press a button. Paseo itself, its plugins, agents and databases can never be stopped from here."}
        </Text>
      </View>
    </Part>
  );
}

function Step({ theme, n, children }: { theme: Theme; n: number; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACE.row }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: theme.colors.accent, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Text style={{ ...TYPE.secondary, color: theme.colors.accentForeground, fontWeight: "700" }}>{n}</Text>
      </View>
      <View style={{ flex: 1, gap: SPACE.hair, paddingTop: SPACE.hair }}>{children}</View>
    </View>
  );
}

function HowToUse({ theme, go }: { theme: Theme; go: Go }) {
  const body = { ...TYPE.body, color: theme.colors.foreground };
  return (
    <Part theme={theme} title="How to use it" icon="ListOrdered">
      <Step theme={theme} n={1}><Text style={body}>Glance at the dot beside <Text style={bold}>Hosts</Text> in the sidebar. Green is calm; press it for a quick check.</Text></Step>
      <Step theme={theme} n={2}>
        <Text style={body}>When things feel slow, open <Text style={bold}>Processes</Text>. The heaviest jobs are at the top, with the workspace or dev server that started them.</Text>
        <Link theme={theme} label="Open Processes" onPress={() => go("processes")} />
      </Step>
      <Step theme={theme} n={3}><Text style={body}>To stop a runaway, select it and press <Text style={bold}>Stop</Text>. You see exactly what will stop, children included, before anything happens.</Text></Step>
      <Step theme={theme} n={4}>
        <Text style={body}>Run a project's dev command in its Paseo terminal (such as <Text style={{ ...TYPE.mono }}>npm run dev</Text>). It appears under <Text style={bold}>Storage</Text> with an Open button.</Text>
        <Link theme={theme} label="Open Storage" onPress={() => go("workspaces")} />
      </Step>
      <Step theme={theme} n={5}><Text style={body}>Watch a service on another machine, such as OmniRoute, under <Text style={bold}>Settings → Tools → Watched services</Text>. A slow or failing answer shows up here.</Text></Step>
    </Part>
  );
}

const CHECK_ICON: Record<SetupCheck["state"], { icon: string; tone: "success" | "danger" | "neutral" }> = {
  ready: { icon: "CircleCheck", tone: "success" }, error: { icon: "CircleAlert", tone: "danger" }, pending: { icon: "Circle", tone: "neutral" }, optional: { icon: "Circle", tone: "neutral" },
};

/** This host's setup checks, for Overview's "Setup checks" fold-out. */
export function Checks({ theme, checks }: { theme: Theme; checks: readonly SetupCheck[] }) {
  return (
    <>
      {checks.map((check) => (
        <View key={check.title} style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACE.row }}>
          {HostIcon ? <View style={{ paddingTop: SPACE.hair }}><HostIcon name={CHECK_ICON[check.state].icon} size={18} color={CHECK_ICON[check.state].tone === "neutral" ? theme.colors.foregroundMuted : toneColor(theme, CHECK_ICON[check.state].tone)} /></View> : null}
          <View style={{ flex: 1, gap: SPACE.hair }}>
            <Text style={{ ...TYPE.item, color: theme.colors.foreground }}>{`${check.title}${check.state === "optional" ? " · optional" : ""}`}</Text>
            <Meta theme={theme}>{check.detail}</Meta>
          </View>
        </View>
      ))}
      <Meta theme={theme}>Optional steps are only needed for what they say. Refresh at the top checks again.</Meta>
    </>
  );
}

const WORDS = [
  { icon: "Server", term: "Host", text: "A computer or container running a Paseo daemon. Pick which one you're looking at with Paseo's host picker." },
  { icon: "HardDrive", term: "Memory limit", text: "A container can only use so much memory before its processes are stopped by the system. Hosts measures against that limit, not the whole machine." },
  { icon: "Hammer", term: "Heavy job", text: "A build, test run, type check, install or dev server. Several at once compete for the same CPU. Change the warning threshold in Processes → Threshold settings or Settings → Tools. Counts above it are flagged; this warning never stops jobs." },
  { icon: "Flame", term: "Runaway", text: "A process stuck at a full CPU core for minutes, or holding a large share of memory." },
  { icon: "Globe", term: "Browser link", text: "A temporary public web address for one dev server. It works on any device and always expires." },
  { icon: "Laptop", term: "Private forward", text: "Makes a remote dev server answer at 127.0.0.1 on your own computer, over SSH or a paired host. Nothing is published." },
  { icon: "Link", term: "Paired host", text: "Another computer running Paseo and Hosts that you've trusted with a pairing code." },
  { icon: "Activity", term: "Watched service", text: "A health address on another machine, such as OmniRoute's, that the daemon checks regularly." },
] as const;

function Glossary({ theme }: { theme: Theme }) {
  return (
    <Part theme={theme} title="Words you'll see" icon="BookOpen">
      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: SPACE.section, rowGap: SPACE.md }}>
        {WORDS.map((word) => (
          <View key={word.term} style={{ flexDirection: "row", alignItems: "flex-start", gap: SPACE.row, flexBasis: 300, flexGrow: 1, flexShrink: 1 }}>
            <IconBadge theme={theme} name={word.icon} size={28} />
            <View style={{ flex: 1, gap: SPACE.hair }}>
              <Text style={{ ...TYPE.item, color: theme.colors.foreground }}>{word.term}</Text>
              <Text style={{ ...TYPE.body, color: theme.colors.foreground }}>{word.text}</Text>
            </View>
          </View>
        ))}
      </View>
    </Part>
  );
}

type Question = { icon: string; question: string; answer: readonly string[]; action?: { label: string; tab: TabId; fold?: Fold } };

/** Help's plain questions (0.11.0), each folded; what "What you can do here" and the troubleshooting list used to say. */
export function helpQuestions(minutes: string, shortcuts: boolean): Question[] {
  return [
    {
      icon: "Network", question: "Which computers have a connector?",
      answer: ["Open Machines and choose Connectors by machine. Search for an MCP to see which online computers have a user-level configuration. Open Connectors on the computer to inspect the apps, accounts and project scopes."],
      action: { label: "Connectors by machine", tab: "connections" },
    },
    {
      icon: "Activity", question: "Is this computer running out of memory?",
      answer: ["In Host, open Physical memory. Headroom shows what programs can still use. Resident swap can stay allocated for hours. Pages read back from swap tells you whether the computer is touching that data now. Open Processes to see which jobs own the memory."],
      action: { label: "Check physical memory", tab: "host" },
    },
    {
      icon: "Flame", question: "How much are my chats costing?",
      answer: ["Open Usage for provider-reported session costs by chat. In a chat, /burn opens its session readings and the cost of individual turns. Some providers only report tokens."],
      action: { label: "Review chat usage", tab: "usage" },
    },
    {
      icon: "Network", question: "How can agents on my computers work together?",
      answer: [
        "Open Machines. Add each computer through Paseo's pairing-link flow, then review agent access separately for each online computer. Access starts off. Enabling shares full daemon control with the other computers you opt in, including agents and files beyond private app grants.",
        "After the computers share access, start a new Claude, Codex or OpenCode agent. It can find remote workspaces, read activity and ask another agent to do a task. Pairing alone never sends a task or migrates an agent. Turning off does not revoke links already shared; rotate credentials separately.",
      ],
      action: { label: "Open Machines", tab: "connections" },
    },
    {
      icon: "Server", question: "Why is my Python HTTP server waiting?",
      answer: ["Listening · waiting for requests means the process is still listening on its port while the operating system waits for work. It is not asleep like a laptop. A listening port does not prove the app's health; Open or a configured health check can help verify it."],
      action: { label: "See running apps", tab: "workspaces" },
    },
    {
      icon: "Globe", question: "How do I open my app in a browser?",
      answer: [
        "Start its dev command (such as npm run dev) in that project's terminal in Paseo. It appears under Storage with an Open button.",
        `Open makes a temporary web address that works on any device, including your phone, with nothing to install. It lasts ${minutes} and can be extended; anyone with the address can see the app until then. The first time, Hosts asks to set up the link helper once. No account is needed.`,
      ],
      action: { label: "Open Storage", tab: "workspaces" },
    },
    {
      icon: "Laptop", question: "Can I open it privately, only on my own computer?",
      answer: [
        "Yes. Pair this host with your own computer once (both need Paseo and Hosts), and its dev servers open at 127.0.0.1 on your computer. Nothing is published.",
        "Already reach this host with SSH keys? Save an SSH forward instead. Both live under Machines.",
      ],
      action: { label: "Pair my computer", tab: "connections", fold: "private" },
    },
    {
      icon: "SearchX", question: "My dev server isn't listed",
      answer: [
        "Storage shows the current snapshot of up to 50 listeners, including apps outside Paseo projects. Search by app or port, or refresh. The inventory does not require a disk check.",
        "Open and port sharing need a verified project association. Register each project folder on its own; your home folder or the whole disk is too broad. A custom server needs a Paseo service script with its port.",
        "After the daemon restarts, open Hosts on that host once so it can read its projects again. Overview's Setup checks show what's missing.",
      ],
      action: { label: "See setup checks", tab: "overview", fold: "setup" },
    },
    {
      icon: "Gauge", question: "This computer feels slow. What's going on?",
      answer: [
        "Open Processes. The heaviest jobs are at the top, with the workspace or dev server that started each one. A job stuck at full CPU, memory near the limit, or too many builds at once are flagged in plain words.",
        "To stop one, select it and press Stop. You see exactly what will stop, children included, before anything happens.",
      ],
      action: { label: "See processes", tab: "processes" },
    },
    {
      icon: "ShieldBan", question: "Why can't I stop this process?",
      answer: [
        "Each protected row says why beside its name. Paseo itself, plugin hosts and their helpers, agent programs, interactive terminal shells, databases, system services and other users' processes stay protected. On a Mac, system programs and desktop apps stay protected too: quit those in their app.",
        "Only the agent CLI itself is protected: dev servers, builds and scripts it starts are intentionally stoppable. Paseo protection covers its own internal workers and plugin hosts, never an agent's work. Close an interactive terminal in Paseo, or use Open chat for an agent program. Tagged jobs can be stopped even after they detach or move outside the workspace, with an extra warning because a tag cannot prove who started them. The chat title and workspace stay on the row; older apps without chat navigation show the title only.",
        "A job inside a workspace without live Paseo ancestry warns: Inside <workspace>, but Paseo didn't start it. Folder location and chat tags do not prove origin. Other processes you own can be stopped after an extra warning: This wasn't started by Paseo. Make sure you don't need it. Cancel is the default. Hosts checks the process again before signalling. Processes asks it to stop, then forces the same process after the grace period. Running apps requests a graceful stop only; Force stop needs a separate review if it remains running. Every step is logged.",
      ],
      action: { label: "See processes", tab: "processes" },
    },
    {
      icon: "HardDrive", question: "My disk is filling up. What can I clear?",
      answer: [
        "Open Storage. It shows how much space is free, what each Paseo workspace uses (biggest first, with whether an agent is working in it), and how much of it looks safe to clear. The sidebar dot warns when the disk is 85% full and turns red at 95%.",
        "Looks safe to clear means a folder a tool makes and manages by itself: installed packages (node_modules, only with a lockfile), framework build files (.next, .nuxt, .svelte-kit), tool caches (.turbo, .vite, .parcel-cache) and Python caches (__pycache__, .pytest_cache), and only when git confirms the folder is ignored and holds nothing else. Build output such as dist, build, out, coverage and test reports is shown by size with Ask an agent, because people sometimes keep hand-made files there. Shared caches (npm, pnpm, browser downloads, tool caches) and the temporary folder are shown by size.",
        "In a workspace's row, Delete removes the build folders that look safe there (installed packages, build files), after a warning that lists exactly what goes and checks each one again. For the shared caches and the temporary folder, Hosts doesn't delete anything itself: press Ask an agent to clean this up, and the agent gets the exact list with paths and sizes, checks nothing is in use or unsaved, clears it, and tells you what it freed. You see the message before it's sent.",
        "Checking sizes reads a lot of files, so it only runs when you ask: Check disk space on Storage (or in the Command Center), or Refresh at the top of Storage. It runs in the background at low priority, one check at a time, and stops after a few minutes with what it found.",
      ],
      action: { label: "Open Storage", tab: "workspaces" },
    },
    {
      icon: "MapPin", question: "Where else does Hosts show disk space?",
      answer: [
        "A workspace's Tools tab: when 500 MB or more of it looks safe to clear, or the disk is 85% full, it shows the workspace's size and Ask an agent to clean this up. Otherwise it's one quiet line at the bottom.",
        "The sidebar dot turns yellow at 85% full and red at 95%; press it, then Free up space. At 95% a chip also appears under every chat's message box, since agents start failing to write files.",
        `In the Command Center: Check disk space and Clean up disk space.${shortcuts ? " In a chat's message box: /disk checks now, /disk clean asks an agent." : ""} In the attach menu, Hosts → Disk report gives an agent the whole picture. Asking an agent about a heavy process mentions the disk when it's low.`,
        "These read the last check. Only Refresh on Storage, Check disk space and /disk start a new one.",
      ],
      action: { label: "Open Storage", tab: "workspaces" },
    },
    {
      icon: "Trash2", question: "What can Delete remove, and what can't it?",
      answer: [
        "Delete removes only folders a tool makes and manages by itself, inside a Paseo workspace or worktree: node_modules, .next, .nuxt, .svelte-kit, .turbo, .vite, .parcel-cache, __pycache__ and .pytest_cache. Only when git says right now that the folder is ignored and holds nothing tracked and nothing new that isn't ignored.",
        "Git-ignored isn't the same as safe to rebuild. dist, build, out, coverage, test-results, playwright-report, storybook-static and .cache can hold files someone made by hand, so they're shown by size with Ask an agent only.",
        "Hosts also looks inside each folder first. Its top level may hold only what its tool creates there (for .next: cache, server, static, the manifests and so on); anything else, such as a file or folder someone added or a link, and Hosts leaves the whole folder. It also leaves any folder holding something that looks like a key or credentials (.pem, .key, .p12, .pfx, .keystore, id_rsa, id_ed25519, service-account JSON, credentials, .npmrc, .netrc, .env files) at any depth. node_modules is checked differently: packages often ship test keys, so Hosts deletes it only when a lockfile (package-lock.json, pnpm-lock.yaml, yarn.lock, bun.lock) sits beside its package.json or the workspace's, and its top level holds only package folders and the package manager's own files. With npm or pnpm, every package there must also be in the lockfile, so an install brings it back.",
        "A known limit: files you put by hand deep inside these tool folders aren't protected; their own tools delete them too (npm ci empties node_modules, a build empties .next). Keys and credentials are still looked for at every depth.",
        "It never deletes your code, a .git folder or any repository, .env files, a whole workspace or worktree, agents' history, Paseo's data, shared caches (npm, pnpm, browser downloads, tool caches) or anything in the temporary folder. Those are Ask an agent only.",
        "It won't delete while an agent is working or waiting in that workspace, while anything runs there other than an idle terminal (a bare shell with nothing running in it; a dev server, build, test, install, script or editor all count), while something has a file inside open, or if anything changed since the check. It refuses if it can't see everything that's running.",
        "Just before each folder is deleted, Hosts looks once more at what's running. A known limit: a program that starts using that build folder in the split second after that last look can still lose it. The worst that can happen is that you run the install or build again.",
        "The warning lists every folder with its size and checks them all again first. The red button says how much it deletes; Cancel is the default, and Enter never confirms. Over 10 GB or 20 folders, you tick \"I understand\" first. It says how each kind comes back (the next install, build or test run). Every delete is logged under Processes → Recent stops.",
        "If Hosts stops in the middle of a delete, the next time it loads it says only what it knows. A folder that hadn't started being deleted goes back whole; if something new is in its place, it's shown as set aside, not deleted. A folder whose delete may have started is put back where possible and shown as possibly incomplete: run the project's install or build to be sure.",
      ],
      action: { label: "Open Storage", tab: "workspaces" },
    },
    {
      icon: "ShieldBan", question: "What does the agent check before it deletes anything?",
      answer: [
        "The message asks it to check each item itself first: that git tracks nothing inside and there's no uncommitted or unpushed work; that no program has it open or is running in it (no dev server, build, test or install); and that it holds nothing that must stay.",
        "It's told never to delete a .git folder or any git repository, .env files, agents' history (~/.claude, ~/.codex), Paseo's data, or a whole project or worktree; not to follow links; to clean npm's and pnpm's caches with their own commands; to skip anything unsure and ask you; and to tell you what it freed.",
        "A worktree no workspace uses any more shows its size with Ask an agent: the agent checks for unpushed work and removes it properly with git, after asking you.",
      ],
    },
    {
      icon: "MemoryStick", question: "A job is eating all the memory. What happens?",
      answer: [
        "Hosts checks memory every 10 seconds, even when Paseo is closed. A job using a quarter or more of this computer's memory, or growing fast, is flagged in plain words, for example \"A test run is using 36 GB, 61% of this computer's memory.\" So is memory pressure, when programs start waiting for memory.",
        "Press Stop beside it (it asks first, then forces it after 10 seconds if it won't stop), or Ask an agent to find out why it grew.",
        "If you'd rather Hosts acted on its own, turn on \"Stop a runaway automatically when memory is nearly full\" under Settings → Tools. It's off by default. When memory has been nearly full for over a minute, it stops the biggest eligible job verified by live daemon ancestry, never Paseo, an agent, a terminal's shell or a database, and the sidebar dot tells you.",
      ],
      action: { label: "See processes", tab: "processes" },
    },
    {
      icon: "Puzzle", question: "A plugin isn't answering. What do I do?",
      answer: [
        "When a Paseo plugin stops answering, Paseo can't add, update or reload any plugin until it's sorted. Hosts spots this in Paseo's own log and says which plugin, for example \"Activity isn't answering (12 timeouts in 10 min)\".",
        "Press Restart. It asks first, then reloads just that plugin. If Paseo is stuck on it, Hosts stops only that plugin's own process and reloads it again. Paseo itself, your agents and the other plugins keep running, and every step is logged.",
      ],
      action: { label: "See what needs attention", tab: "host" },
    },
    {
      icon: "Archive", question: "I archived a workspace. Is anything still running?",
      answer: [
        "For a day after you archive a workspace, Hosts looks in its folder for anything still listening on a port, such as a dev server started outside Paseo's terminals. Each one shows under What needs attention, with Stop and Ask an agent.",
        "Nothing is stopped by itself. Stop shows exactly what will stop, and asks first.",
      ],
      action: { label: "See what needs attention", tab: "host" },
    },
    {
      icon: "Bot", question: "Can an agent help fix it?",
      answer: [
        "Yes. Beside a runaway process, a dev server that stopped, or a slow or down watched service, press Ask an agent. Pick a chat in that workspace, or start a new one, and read exactly what will be sent first: what's wrong, the figures, the last lines of the dev server's output when Hosts can find them, and a suggested next step.",
        "Passwords, tokens and keys are removed from commands and output before you see the text. A chat that is busy gets it added to what it's doing; it isn't interrupted. The message asks the agent to check with you before stopping or restarting anything.",
        "You can also attach Hosts information to any message yourself: choose Hosts in the message box's attach menu, then heavy processes, what needs attention, a dev server's recent output or a watched service.",
      ],
      action: { label: "See what needs attention", tab: "host" },
    },
    {
      icon: "ShieldCheck", question: "What can and can't be stopped?",
      answer: [
        "Your own jobs, including detached chat jobs, can be stopped after asking. Jobs started outside Paseo and detached jobs carrying only a chat tag get an extra warning. The memory guard acts only on jobs with verified live daemon ancestry; being inside a workspace does not qualify. Paseo itself, plugins, agent programs, terminal shells, databases, system services and Mac desktop apps stay protected. Nothing is stopped automatically unless you turn on the memory guard under Settings → Tools.",
        "A stop asks first, waits a few seconds, and only then forces it. A plugin is never stopped like this; it can only be restarted, and only its own process. Every stop and restart is listed under Processes → Recent stops and restarts.",
      ],
    },
    {
      icon: "FolderSync", question: "How do I copy a project from another computer?",
      answer: [
        "Pair the two computers first. On the one that has the project, allow that pairing to download it. Then, on this one, preview the project and receive it into a new folder.",
        "Only committed Git history is copied (up to 32 MiB). Uncommitted files, chats and Git LFS files are not.",
      ],
      action: { label: "Copy a project", tab: "overview", fold: "sync" },
    },
    {
      icon: "Activity", question: "Can Hosts tell me when a service is slow or down?",
      answer: [
        "Yes. Add its health address under Settings → Tools → Watched services. Hosts checks it on its schedule; a slow or failing answer turns the sidebar dot amber or red.",
        "When the AI Router plugin is set up here, Overview offers to watch its OmniRoute in one press.",
      ],
    },
    {
      icon: "MessageSquareWarning", question: "What's the small chip under my message box?",
      answer: [
        "It appears only when that chat's workspace needs you: its dev server stopped, a browser link or forward failed, or one of its jobs is slowing the host down. Also when the disk is 95% full, in every chat. Press it to see the details. A calm chat shows nothing.",
        "Turn it off under Settings → Tools.",
      ],
    },
    {
      icon: "Zap", question: "Is there a quicker way to check?",
      answer: [
        "The dot beside Hosts in the sidebar is green when all is calm. Press it for a quick check without opening this page.",
        `In the Command Center: Open Tools, Show heavy processes, Check host now, and Check disk space.${shortcuts ? " In a chat's message box: /hosts opens this workspace's Tools tab, /heavy-processes shows the heaviest jobs, /check-host checks now, and /disk checks disk space." : ""}`,
      ],
    },
    {
      icon: "WifiOff", question: "A private link won't connect",
      answer: [
        "Both computers must be online with Hosts running. If it still won't connect, use a browser link or your SSH keys instead.",
      ],
      action: { label: "Open private links", tab: "connections", fold: "private" },
    },
  ];
}

/**
 * The Help tab: plain questions only, each folded (0.12.1). The walkthrough
 * that used to sit unfolded below them is the first question, "How does
 * Hosts work?".
 */
export function HelpTab({ theme, compact, go, minutes, shortcuts }: { theme: Theme; compact: boolean; go: Go; minutes: string; shortcuts: boolean }) {
  const [search, setSearch] = useState("");
  const terms = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = (words: string) => terms.every(term => words.toLowerCase().includes(term));
  const topics = helpQuestions(minutes, shortcuts).filter(item => matches([item.question, ...item.answer, item.action?.label].join(" ")));
  const intro = matches("Introduce Tools create author publish skill plugin commands /tools-intro /burn /create-skill");
  const remote = matches("remote browser laptop closed offline recovery setup headless SSH");
  const tour = matches("How does Tools work Hosts walkthrough guide glossary");
  return <View style={{ gap: SPACE.md }}>
    <View style={{ alignItems: "flex-start" }}><SetupGuideAction theme={theme} /></View>
    <Field theme={theme} label="Search the guide" clearLabel="Clear guide search" placeholder="Try memory, connectors or skills" value={search} onChangeText={setSearch} />
    {!topics.length && !intro && !remote && !tour && <Meta theme={theme}>No matching topics. Try a shorter search.</Meta>}
    <Accordion theme={theme}>
      {intro && <AccordionItem theme={theme} compact={compact} icon="BookOpen" title="Introduce Tools or create a skill" summary="Commands for this chat and guides for authors">
        <Meta theme={theme}>In a chat, run /tools-intro to send an introduction, or /burn to see its usage. Run /create-skill to open the skill editor.</Meta>
        <Row>
          <Button theme={theme} label="Write a skill" onPress={() => openSkillEditor()} />
          <Link theme={theme} label="Skill creator guide" onPress={() => { void Linking.openURL("https://github.com/itsjustanks/paseo-superpowers/blob/main/skills/tools-skill-creator/SKILL.md"); }} />
          <Link theme={theme} label="Plugin author guide" onPress={() => { void Linking.openURL("https://github.com/itsjustanks/paseo-superpowers/blob/main/skills/tools-plugin-author/SKILL.md"); }} />
        </Row>
      </AccordionItem>}
      {remote && <AccordionItem theme={theme} compact={compact} icon="LifeBuoy" title="How do I work with my laptop closed?" summary="Watch a remote browser, connect hosts, or recover an offline target">
        <Text style={{ ...TYPE.body, color: theme.colors.foreground }}>Select an always-on remote host in Paseo. Use Paseo’s browser or the Remote Browser plugin on that host. A sleeping laptop cannot keep its own local host running.</Text>
        <Text style={{ ...TYPE.body, color: theme.colors.foreground }}>Agent access under Machines shares full daemon authority only after explicit confirmation; it is separate from private app and file grants. For an offline target, select an online helper and open Recover another host. Saved SSH connections never run automatically.</Text>
        <Row><Button theme={theme} label="Recover another host" onPress={() => go("connections", "recovery")} /><Link theme={theme} label="Headless setup guide" onPress={() => { void Linking.openURL("https://github.com/itsjustanks/paseo-superpowers/blob/main/docs/headless-setup.md").catch(() => undefined); }} /></Row>
      </AccordionItem>}
      {tour && <AccordionItem theme={theme} compact={compact} icon="BookOpen" title="How does Tools work?" summary="What it watches, what it does about it, and the words it uses">
        <WhatIs theme={theme} />
        <Divider theme={theme} />
        <HowItWorks theme={theme} compact={compact} />
        <Divider theme={theme} />
        <HowToUse theme={theme} go={go} />
        <Divider theme={theme} />
        <Glossary theme={theme} />
      </AccordionItem>}
      {topics.map((item) => (
        <AccordionItem key={item.question} theme={theme} compact={compact} icon={item.icon} title={item.question}>
          {item.answer.map((line) => <Text key={line} style={{ ...TYPE.body, color: theme.colors.foreground }}>{line}</Text>)}
          {item.action ? <Row><Button theme={theme} label={item.action.label} onPress={() => go(item.action!.tab, item.action!.fold)} /></Row> : null}
        </AccordionItem>
      ))}
    </Accordion>
  </View>;
}
