import React, { useRef, useState, type ComponentType, type Ref } from "react";
import * as UI from "@getpaseo/plugin/client/ui";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import {
  widgetBridge,
  type AppSnapshot,
  type WidgetCall,
} from "../shared/mcp-app-bridge";
import { isDarkSurface } from "./connectors/ui";

type FrameHandle = { postMessage(msg: unknown): void };
export const AppFrame = (
  UI as unknown as {
    HtmlFrame?: ComponentType<{
      ref: Ref<FrameHandle>;
      html: string;
      height: number;
      autoHeight?: { min: number; max: number };
      scrollEnabled: boolean;
      onMessage(msg: unknown): void;
      onError(error: { type: string }): void;
    }>;
  }
).HtmlFrame;
type Action = (
  operation: number,
  name: string,
  args: Record<string, unknown>,
) => Promise<Record<string, unknown>>;
interface FrameProps {
  html: string;
  label: string;
  foreground: string;
  background: string;
  initialTool?: string;
  callable?: string[];
  snapshot?: AppSnapshot;
  run?: Action;
}
export function AppAction({
  label,
  color,
  press,
  disabled,
}: {
  label: string;
  color: string;
  press(): void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={press}
      style={{
        minHeight: 44,
        justifyContent: "center",
        paddingHorizontal: 10,
        alignSelf: "flex-start",
      }}
    >
      <Text style={{ color, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
export function McpAppFrame(props: FrameProps) {
  const ref = useRef<FrameHandle>(null);
  const operation = useRef(0);
  const executing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState<WidgetCall | null>(null);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [json, setJson] = useState("{}");
  const [notice, setNotice] = useState("");
  const currentRequest = useRef<WidgetCall | null>(null);
  const [bridge] = useState(() =>
    widgetBridge(
      (m) => ref.current?.postMessage(m),
      props.callable ?? [],
      (call) => {
        currentRequest.current = call;
        setPending(call);
      },
      isDarkSurface(props.background) ? "dark" : "light",
      props.snapshot,
      () => setReady(true),
    ),
  );
  const decide = async (allow: boolean) => {
    if (!pending || currentRequest.current !== pending || executing.current)
      return;
    currentRequest.current = null;
    executing.current = true;
    setBusy(true);
    try {
      if (allow && props.run)
        bridge.finish(
          pending.id,
          await props.run(++operation.current, pending.name, pending.args),
        );
      else bridge.finish(pending.id, undefined, "Declined by user.");
    } catch {
      bridge.finish(
        pending.id,
        undefined,
        "No confirmed result. Check the connector before trying again.",
      );
    } finally {
      setPending(null);
      executing.current = false;
      setBusy(false);
    }
  };
  async function runInitial() {
    if (
      !props.initialTool ||
      !props.run ||
      !ready ||
      executing.current ||
      currentRequest.current
    )
      return;
    let args: Record<string, unknown>;
    try {
      args = JSON.parse(json);
      if (
        !args ||
        Array.isArray(args) ||
        typeof args !== "object" ||
        json.length > 8192
      )
        throw Error();
    } catch {
      setNotice("Enter a JSON object of up to 8,192 characters.");
      return;
    }
    executing.current = true;
    setBusy(true);
    setNotice("");
    try {
      const result = await props.run(
        ++operation.current,
        props.initialTool,
        args,
      );
      bridge.deliver({ input: args, result });
      setEditing(false);
    } catch {
      setNotice(
        "No confirmed result. Check the connector before trying again.",
      );
    } finally {
      executing.current = false;
      setBusy(false);
    }
  }
  if (!AppFrame || failed)
    return (
      <Text style={{ color: props.foreground }}>
        This app could not load in Paseo.
      </Text>
    );
  return (
    <View style={{ minWidth: 0, gap: 6 }}>
      <AppFrame
        ref={ref}
        html={props.html}
        height={props.snapshot ? 160 : 320}
        autoHeight={props.snapshot ? { min: 96, max: 480 } : undefined}
        scrollEnabled
        onMessage={bridge.receive}
        onError={(e) => {
          if (e.type === "load" || e.type === "script") setFailed(true);
        }}
      />
      {props.initialTool &&
        props.callable?.includes(props.initialTool) &&
        ready &&
        !pending && (
          <View>
            <AppAction
              label={
                editing ? "Hide arguments" : "Run " + props.initialTool + "…"
              }
              color={props.foreground}
              disabled={busy}
              press={() => {
                setNotice("");
                setEditing(!editing);
              }}
            />
            {editing && (
              <View style={{ gap: 4 }}>
                <Text style={{ color: props.foreground }}>
                  Arguments for {props.label} · {props.initialTool}
                </Text>
                <TextInput
                  accessibilityLabel="Tool arguments as JSON"
                  multiline
                  value={json}
                  onChangeText={setJson}
                  maxLength={8192}
                  editable={!busy}
                  style={{
                    color: props.foreground,
                    minHeight: 44,
                    borderWidth: 1,
                    borderRadius: 6,
                    borderColor: props.foreground,
                    padding: 8,
                  }}
                />
                <AppAction
                  color={props.foreground}
                  label={busy ? "Running…" : "Run and show result"}
                  disabled={busy}
                  press={() => void runInitial()}
                />
              </View>
            )}
            {notice && (
              <Text
                accessibilityRole="alert"
                style={{ color: props.foreground }}
              >
                {notice}
              </Text>
            )}
          </View>
        )}
      {pending && (
        <View
          style={{
            padding: 12,
            gap: 6,
            borderWidth: 1,
            borderRadius: 8,
            borderColor: props.foreground,
            backgroundColor: props.background,
          }}
        >
          <Text style={{ color: props.foreground, fontWeight: "600" }}>
            {props.label} requests {pending.name}
          </Text>
          <ScrollView style={{ maxHeight: 180 }}>
            <Text selectable style={{ color: props.foreground }}>
              {JSON.stringify(pending.args, null, 2)}
            </Text>
          </ScrollView>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            <AppAction
              color={props.foreground}
              label={busy ? "Running…" : "Run tool once"}
              press={() => void decide(true)}
              disabled={busy}
            />
            <AppAction
              color={props.foreground}
              label="Decline"
              press={() => void decide(false)}
              disabled={busy}
            />
          </View>
        </View>
      )}
    </View>
  );
}
