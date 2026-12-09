import { WorkerProfileAction } from "./worker-profile-action";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useSettings, type PluginClientContext, type PluginSurfaceProps, type SettingsState } from "@getpaseo/plugin/client";
import { setupSteps, superpowersSetupSettings, type SetupDestination, type SetupOutcome } from "../shared/setup-guide";
import { Sheet } from "./feedback";
import { Button, IconBadge, RADIUS, SPACE, TYPE } from "./kit";

type OpenDestination = (destination: SetupDestination) => void;
type GuideSettings = SettingsState<typeof superpowersSetupSettings.schema>;
type GuideProps = Pick<PluginSurfaceProps, "theme" | "host" | "layout"> & {
  children: ReactNode;
  openDestination: OpenDestination;
  auto?: boolean;
};

const offered = new Set<string>();
const SetupGuideContext = createContext<(() => void) | null>(null);

/** Wrap only a registered Superpowers destination, never a chat or workspace panel. */
export function withSetupGuide<Props extends PluginSurfaceProps>(Screen: ComponentType<Props>, openDestination: OpenDestination) {
  return function GuidedScreen(props: Props) {
    return <SetupGuideBoundary {...props} openDestination={openDestination}><Screen {...props} /></SetupGuideBoundary>;
  };
}

export function registerSetupGuideSettings(client: PluginClientContext, openDestination: OpenDestination) {
  if (typeof client.addSettingsScreen !== "function") return () => {};
  return client.addSettingsScreen({
    id: "superpowers-setup-guide", title: "Setup guide", icon: "Compass",
    Component: props => <SetupGuideBoundary {...props} auto={false} openDestination={openDestination}>
      <View style={{ gap: SPACE.sm, padding: SPACE.row, alignItems: "flex-start" }}>
        <Text style={{ ...TYPE.body, color: props.theme.colors.foreground }}>Explore Projects, Tools, Plugins and Secrets.</Text>
        <SetupGuideAction theme={props.theme} />
      </View>
    </SetupGuideBoundary>,
  });
}

export function SetupGuideAction({ theme }: Pick<PluginSurfaceProps, "theme">) {
  const open = useContext(SetupGuideContext);
  return open ? <Button theme={theme} label="Open setup guide" icon="Compass" onPress={open} /> : null;
}

export function SetupGuideBoundary(props: GuideProps) {
  // Some legacy clients still render plugin surfaces without the settings hook.
  // They can open a guide on demand, and supported clients share completion via the host.
  return typeof useSettings === "function"
    ? <GuideWithSettings key={props.host.id} {...props} />
    : <SetupGuide key={props.host.id} {...props} settings={null} />;
}

function GuideWithSettings(props: GuideProps) {
  const settings = useSettings(superpowersSetupSettings);
  return <SetupGuide {...props} settings={settings} />;
}

function SetupGuide({ host, theme, layout, children, openDestination, auto = true, settings }: GuideProps & { settings: GuideSettings | null }) {
  const [open, setOpen] = useState(false);
  const pending = settings?.status === "ready" && settings.values.outcome === "pending";
  useEffect(() => {
    if (!auto || !pending || offered.has(host.id)) return;
    offered.add(host.id);
    setOpen(true);
  }, [auto, host.id, pending]);

  const show = () => {
    offered.add(host.id);
    setOpen(true);
  };

  return <SetupGuideContext.Provider value={show}>
    <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
      {open && <GuideDialog host={host} theme={theme} layout={layout} settings={settings} close={() => setOpen(false)}
        openDestination={target => {
          setOpen(false);
          openDestination(target);
        }} />}
      {children}
    </View>
  </SetupGuideContext.Provider>;
}

function GuideDialog({ host, theme, layout, settings, close, openDestination }: Pick<GuideProps, "host" | "theme" | "layout" | "openDestination"> & {
  settings: GuideSettings | null;
  close(): void;
}) {
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const alive = useRef(false);
  const heading = useRef<View>(null);
  const current = setupSteps[step]!;
  const last = step === setupSteps.length - 1;
  const { colors } = theme;

  useLayoutEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  useLayoutEffect(() => {
    const handle = globalThis.setTimeout(() => heading.current?.focus?.(), 0);
    return () => globalThis.clearTimeout(handle);
  }, [step]);

  async function finish(outcome: SetupOutcome) {
    if (busy.current) return;
    if (!settings) { close(); return; }
    if (settings.status !== "ready") {
      setError("The host couldn’t save your choice. Close the guide or try again when the host is available.");
      return;
    }
    // A replay can complete a skipped guide. Skipping a replay preserves completion.
    if (settings.values.outcome === outcome || (outcome === "skipped" && settings.values.outcome === "completed")) {
      close();
      return;
    }

    busy.current = true;
    setSaving(true);
    setError("");
    try {
      const saved = await settings.save({ outcome }, settings.revision);
      if (!alive.current) return;
      if (saved) close();
      else setError("The host couldn’t save your choice. Try again or close the guide.");
    } catch {
      if (alive.current) setError("The host couldn’t save your choice. Try again or close the guide.");
    } finally {
      busy.current = false;
      if (alive.current) setSaving(false);
    }
  }

  return <Sheet title="Get started with Superpowers" open busy={saving} onClose={close}
    fallbackCloseLabel="Close setup guide" colors={{ surface: colors.surface1, border: colors.border, foreground: colors.foreground }}
    contentContainerStyle={{ gap: SPACE.md, padding: layout.compact ? SPACE.md : SPACE.section }}>
    <View style={{ gap: SPACE.sm }}>
      <Text style={{ ...TYPE.small, color: colors.foregroundMuted }}>Step {step + 1} of {setupSteps.length} · {host.label}</Text>
      <View accessible={false} aria-hidden style={{ flexDirection: "row", gap: SPACE.xs }}>
        {setupSteps.map((item, index) => <View key={item.destination} style={{
          flex: 1, height: 3, borderRadius: RADIUS.pill, backgroundColor: index <= step ? colors.accent : colors.border,
        }} />)}
      </View>
    </View>
    <View style={{ gap: SPACE.row, padding: SPACE.md, backgroundColor: colors.surface0, borderRadius: RADIUS.card, borderWidth: 1, borderColor: colors.border }}>
      <IconBadge theme={theme} name={current.icon} size={40} />
      <View key={step} ref={heading} tabIndex={-1} accessibilityRole="header" accessibilityLabel={current.title}>
        <Text style={{ ...TYPE.section, color: colors.foreground }}>{current.title}</Text>
      </View>
      <Text style={{ ...TYPE.body, color: colors.foreground }}>{current.description}</Text>
      <View style={{ alignItems: "flex-start" }}>
        <Button theme={theme} label={current.action} icon="ArrowUpRight" disabled={saving} onPress={() => {
          if (!busy.current) openDestination(current.destination);
        }} />
      </View>
    </View>
    {current.destination === "daemon-link" && <WorkerProfileAction key={host.id} theme={theme} />}
    {step === 0 && <Text style={{ ...TYPE.small, color: colors.foregroundMuted }}>Reopen this guide any time from Help or Settings.</Text>}
    {error ? <Text accessibilityRole="alert" style={{ ...TYPE.body, color: colors.statusDanger }}>{error}</Text> : null}
    <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: SPACE.sm }}>
      <Button theme={theme} label="Skip guide" disabled={saving} onPress={() => { void finish("skipped"); }} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.sm }}>
        {step > 0 && <Button theme={theme} label="Back" disabled={saving} onPress={() => { setError(""); setStep(step - 1); }} />}
        {last ? <Button theme={theme} label="Done" primary busy={saving} onPress={() => { void finish("completed"); }} /> :
          <Button theme={theme} label="Next" primary disabled={saving} onPress={() => { setError(""); setStep(step + 1); }} />}
      </View>
    </View>
  </Sheet>;
}
