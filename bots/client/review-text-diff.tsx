import { useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "@getpaseo/plugin/client";
import { Markdown } from "@getpaseo/plugin/client/ui";
import { skillMarkdownPreview, textDiff } from "./review-content";
import { messages } from "./strings";
import { Button, ModalText, row, useUiMetrics, type Theme } from "./ui";

export function ReviewDiffCard({ theme, title, preview, markdown, children }: {
  theme: Theme; title: string; preview?: ReactNode; markdown?: boolean; children: ReactNode;
}) {
  const { t } = useTranslation(messages);
  const [showPreview, setShowPreview] = useState(false);
  const { border, surface0 } = theme.colors;
  const action = t(showPreview ? "reviewViewChanges" : markdown ? "reviewMarkdownPreview" : "preview");
  return <View style={{ borderWidth: 1, borderColor: border, borderRadius: 8, backgroundColor: surface0, overflow: "hidden" }}>
    <View style={{ ...row, paddingLeft: 12, paddingVertical: preview === undefined ? 8 : 0,
      borderBottomWidth: 1, borderColor: border }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <ModalText theme={theme} muted size="caption">{title}</ModalText>
      </View>
      {preview !== undefined && <View style={{ flexShrink: 0, padding: 8 }}>
        <Button theme={theme} quiet compact label={action} accessibleLabel={t("reviewDiffAction", { action, field: title })}
          onPress={() => setShowPreview((current) => !current)} />
      </View>}
    </View>
    {showPreview ? <View style={{ padding: 12 }}>{preview}</View> : children}
  </View>;
}

function SkillMarkdownPreview({ theme, content }: { theme: Theme; content: string }) {
  const { body, metadata } = skillMarkdownPreview(content);
  return <View style={{ gap: 12 }}>
    {typeof metadata === "string" ? <ModalText theme={theme} muted size="caption">{metadata}</ModalText>
      : !!metadata?.length && <View style={{ gap: 6, padding: 8, borderRadius: 6, backgroundColor: theme.colors.surface1 }}>
        {metadata.map(([key, value]) => <View key={key} style={{ ...row, alignItems: "flex-start" }}>
          <View style={{ width: "32%" }}><ModalText theme={theme} muted size="caption">{key}</ModalText></View>
          <View style={{ flex: 1, minWidth: 0 }}><ModalText theme={theme} size="caption">{value}</ModalText></View>
        </View>)}
      </View>}
    {!!body.trim() && <Markdown>{body}</Markdown>}
  </View>;
}

export function ReviewTextDiff({ before, after, theme, title, testID, markdown }: {
  before?: string; after: string; theme: Theme; title: string; testID?: string; markdown?: boolean;
}) {
  const { t } = useTranslation(messages);
  const { colors } = theme;
  const { monoFontFamily, codeFontSize: fontSize } = useUiMetrics();
  const rows = useMemo(() => before === undefined ? null : textDiff(before, after), [before, after]);
  const code = {
    fontFamily: monoFontFamily,
    fontSize, lineHeight: Math.ceil(fontSize * 1.5),
  };

  const preview = markdown ? <SkillMarkdownPreview theme={theme} content={after} /> : <ModalText theme={theme}>{after || "—"}</ModalText>;
  return <ReviewDiffCard {...{ theme, title, markdown }} preview={rows === null ? undefined : preview}>
    {rows === null ? <View style={{ padding: 12 }}>{preview}</View> :
      <View testID={testID}>
        {rows.map((row, index) => {
          if (row.kind === "gap") return <Text key={index} accessibilityLabel={t("reviewUnchangedLines")}
            style={{ ...code, paddingHorizontal: 12, color: colors.foregroundMuted, backgroundColor: colors.surface1 }}>⋯</Text>;
          const added = row.kind === "add";
          const changed = row.kind !== "context";
          const tint = added ? colors.statusSuccess : colors.statusDanger;
          return <View key={index} style={{ flexDirection: "row", paddingHorizontal: 8, paddingVertical: 2 }}>
            {changed && <View pointerEvents="none" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0,
              backgroundColor: tint, opacity: 0.15 }} />}
            <View aria-hidden style={{ flexDirection: "row", borderRightWidth: 1, borderColor: colors.border }}>
              <Text style={{ ...code, minHeight: code.lineHeight, width: fontSize * 1.5, textAlign: "center", color: tint }}>
                {changed ? added ? "+" : "−" : ""}
              </Text>
            </View>
            <Text selectable accessibilityLabel={changed ? `${t(added ? "reviewAdded" : "reviewRemoved")}: ${row.text}` : undefined}
              style={{ ...code, flex: 1, minWidth: 0, paddingLeft: 8, color: colors.foreground }}>{row.text}</Text>
          </View>;
        })}
      </View>}
  </ReviewDiffCard>;
}
