import React from "react";
import { createRoot } from "react-dom/client";
import { View, useWindowDimensions } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Projects } from "../../client/projects";
import { ProjectFiles } from "../../client/project-files";
const light = new URLSearchParams(location.search).has("light");
const colors = { foreground: light ? "#17212f" : "#e4e9f2", foregroundMuted: light ? "#667384" : "#94a3b8",
  surface0: light ? "#fff" : "#10141c", surface1: light ? "#f5f7fa" : "#151b26", surface2: light ? "#e1ecf7" : "#20364a",
  border: light ? "#d8e0e9" : "#2a3546", accent: "#2ba8df", accentForeground: "#fff", statusDanger: "#e36464" };
function Fixture() {
  const { width } = useWindowDimensions();
  const [queryClient] = React.useState(() => new QueryClient());
  return <QueryClientProvider client={queryClient}>
  <View style={{ flex: 1, minHeight: 0, backgroundColor: colors.surface0 }}>
    {new URLSearchParams(location.search).has("projects") ? <Projects {...({ theme: { colors }, host: { id: "explorer-fixture", label: "Fixture host" }, layout: { compact: width < 700 }, params: { project: "explorer-fixture", section: "Files" }, navigateProject: () => {}, open: () => {} } as any)} /> : <ProjectFiles theme={{ colors } as any} hostId="explorer-fixture" project={{ id: "explorer-fixture", name: "Superpowers", root: "/fictional/superpowers" }} />}
  </View>
</QueryClientProvider>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
