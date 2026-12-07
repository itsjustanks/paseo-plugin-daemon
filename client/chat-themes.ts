// Paseo applies a plugin theme only when the user selects it in Appearance.
const themes = [
  { id: "chats-dark", name: "Chats Dark", appearance: "dark",
    colors: { background: "#1c1c1c", foreground: "#eeeeee", raised: "#242424", control: "#303030", border: "#404040",
      accent: "#75b8ff", mutedForeground: "#b0b0b0", ring: "#75b8ff", sidebar: "#1c1c1c", sidebarHover: "#292929", sidebarSelected: "#343434" } },
  { id: "chats-light", name: "Chats Light", appearance: "light",
    colors: { background: "#ffffff", foreground: "#202124", raised: "#f6f6f6", control: "#ededed", border: "#d6d6d6",
      accent: "#185da5", mutedForeground: "#575c63", ring: "#185da5", sidebar: "#fafafa", sidebarHover: "#f0f0f0", sidebarSelected: "#e4ebf4" } },
] as const;

export function registerChatThemes(client: object) {
  const host = client as { addTheme?(theme: (typeof themes)[number]): unknown };
  if (typeof host.addTheme === "function") for (const theme of themes) host.addTheme(theme);
}
