import React, { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import {
  callMcpApp,
  closeMcpApp,
  openMcpApp,
  type AppSource,
} from "../../shared/mcp-apps";
import { AppFrame, McpAppFrame } from "../mcp-app-frame";
import { Button, useTokens } from "./ui";

export function ConnectorApp({
  source,
  name,
}: {
  source: AppSource;
  name: string;
}) {
  const t = useTokens();
  const open = useRpc(openMcpApp),
    close = useRpc(closeMcpApp),
    call = useRpc(callMcpApp);
  const closeRef = useRef(close);
  closeRef.current = close;
  const generation = useRef(0);
  const loading = useRef(false);
  const lease = useRef<string | null>(null);
  const [app, setApp] = useState<Awaited<ReturnType<typeof open>> | null>(null);
  const [waiting, setWaiting] = useState(false),
    [error, setError] = useState(false);
  function release() {
    generation.current++;
    const id = lease.current;
    lease.current = null;
    if (id) void closeRef.current({ session: id }).catch(() => {});
  }
  useEffect(() => release, []);
  async function activate() {
    if (loading.current) return;
    if (app) {
      release();
      setApp(null);
      return;
    }
    loading.current = true;
    setWaiting(true);
    setError(false);
    const rev = ++generation.current;
    try {
      const result = await open(source);
      if (rev !== generation.current) {
        void closeRef.current({ session: result.session }).catch(() => {});
        return;
      }
      lease.current = result.session;
      setApp(result);
    } catch {
      if (rev === generation.current) setError(true);
    } finally {
      loading.current = false;
      if (rev === generation.current) setWaiting(false);
    }
  }
  if (!AppFrame) return null;
  return (
    <View style={{ paddingHorizontal: t.space.sm }}>
      <Button
        label={app ? "Close app" : "Open app"}
        loading={waiting}
        variant="ghost"
        onPress={() => void activate()}
      />
      {error && (
        <Text style={t.text.caption}>
          Couldn’t open this connector’s app. Refresh its tools and try again.
        </Text>
      )}
      {app && (
        <McpAppFrame
          key={app.session}
          label={name}
          html={app.html}
          foreground={t.color.fg}
          background={t.color.surface0}
          initialTool={source.tool}
          callable={app.callable}
          run={async (operation, tool, args) =>
            (
              await call({
                session: app.session,
                operation,
                name: tool,
                args: args as Parameters<typeof call>[0]["args"],
              })
            ).result
          }
        />
      )}
    </View>
  );
}
