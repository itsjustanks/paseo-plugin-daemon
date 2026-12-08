import { Text, View } from "react-native";
import { useState } from "react";
import { openExternal } from "../web";
import type { PluginTheme } from "@getpaseo/plugin";
import { parseMarkdown, type Block, type Inline } from "../../shared/memories/md-parse";

export const isMarkdown = (path: string) => /\.(md|markdown)$/i.test(path);
/** Native views only: HTML is text, images have no fetch/render path, links require a press. */
export function MarkdownPreview({ text, theme }: { text: string; theme: PluginTheme }) {
  const c = theme.colors;
  const [linkError, setLinkError] = useState("");
  async function openLink(href: string) {
    setLinkError("");
    try {
      await openExternal(href);
    } catch {
      setLinkError("Couldn’t open the link. " + href);
    }
  }
  function inline(nodes: Inline[]): React.ReactNode {
    return nodes.map((n, i) =>
      n.t === "text" ? (
        n.v
      ) : n.t === "br" ? (
        "\n"
      ) : n.t === "code" ? (
        <Text key={i} style={{ fontFamily: "monospace", backgroundColor: c.surface2 }}>
          {n.v}
        </Text>
      ) : (
        <Text
          key={i}
          accessibilityRole={n.t === "link" ? "link" : undefined}
          onPress={n.t === "link" ? () => void openLink(n.href) : undefined}
          style={{
            fontWeight: n.t === "strong" ? "700" : undefined,
            fontStyle: n.t === "em" ? "italic" : undefined,
            color: n.t === "link" ? c.accent : undefined,
            textDecorationLine: n.t === "link" ? "underline" : n.t === "del" ? "line-through" : undefined,
          }}
        >
          {inline(n.c)}
        </Text>
      )
    );
  }
  function blocks(rows: Block[]): React.ReactNode {
    return rows.map((b, i) => {
      if (b.t === "rule") return <View key={i} style={{ borderBottomWidth: 1, borderColor: c.border }} />;
      if (b.t === "list")
        return (
          <View key={i} style={{ gap: 8 }}>
            {b.items.map((item, j) => (
              <View key={j} style={{ flexDirection: "row", gap: 10 }}>
                <Text style={{ color: c.foreground }}>{b.ordered ? `${b.start + j}.` : "•"}</Text>
                <View style={{ flex: 1, minWidth: 0, gap: 8 }}>{blocks(item.blocks)}</View>
              </View>
            ))}
          </View>
        );
      if (b.t === "quote")
        return (
          <View key={i} style={{ borderLeftWidth: 3, borderColor: c.border, paddingLeft: 12, gap: 8 }}>
            {blocks(b.blocks)}
          </View>
        );
      if (b.t === "table")
        return (
          <View key={i} style={{ gap: 8 }}>
            {[b.head, ...b.rows].map((row, j) => (
              <Text key={j} selectable style={{ color: c.foreground, lineHeight: 24 }}>
                {row
                  .map((cell) => inline(cell))
                  .reduce<React.ReactNode[]>((a, v) => [...a, ...(a.length ? ["  |  "] : []), v], [])}
              </Text>
            ))}
          </View>
        );
      return (
        <Text
          key={i}
          selectable
          accessibilityRole={b.t === "heading" ? "header" : undefined}
          style={{
            color: c.foreground,
            fontSize: b.t === "heading" ? (b.level === 1 ? 26 : 21) : 15,
            lineHeight: b.t === "heading" ? 34 : 24,
            fontWeight: b.t === "heading" ? "600" : undefined,
            fontFamily: b.t === "code" ? "monospace" : undefined,
            backgroundColor: b.t === "code" ? c.surface2 : undefined,
            padding: b.t === "code" ? 12 : 0,
          }}
        >
          {b.t === "code" ? b.v : inline(b.c)}
        </Text>
      );
    });
  }
  return (
    <View style={{ gap: 16, minWidth: 0, paddingVertical: 16 }}>
      {linkError && (
        <Text selectable accessibilityRole="alert" style={{ color: c.statusDanger }}>
          {linkError}
        </Text>
      )}
      {blocks(parseMarkdown(text, { frontmatter: false }))}
    </View>
  );
}
