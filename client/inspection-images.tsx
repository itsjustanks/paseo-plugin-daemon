import type { ComponentType } from "react";
import { useState } from "react";
import type { PluginClientContext, PluginTimelineItemProps } from "@getpaseo/plugin/client";
import * as HostUI from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import { INSPECTION_IMAGES_KIND, INSPECTION_IMAGES_VERSION, InspectionImagesDataSchema,
  inspectionImageSources, transformInspectionImages, type InspectionImagesData } from "../shared/inspection-images";

type MarkdownSurface = ComponentType<{ children: string }>;

export function inspectionImagesRow(Markdown: MarkdownSurface) {
  function InspectionImages({ item, theme }: PluginTimelineItemProps<InspectionImagesData>) {
    const [expanded, setExpanded] = useState(false);
    const count = inspectionImageSources(item.data.text)?.length ?? 0;
    const label = `${expanded ? "Hide" : "Show"} inspection ${count === 1 ? "image" : `images (${count})`}`;
    return <View style={{ minWidth: 0 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={label}
        accessibilityState={{ expanded }} onPress={() => setExpanded((value) => !value)}
        style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start" }}>
        <Text style={{ color: theme.colors.foregroundMuted }}>{label}</Text>
      </Pressable>
      {expanded ? <Markdown>{item.data.text}</Markdown> : null}
    </View>;
  }
  return function InspectionImagesSource(props: PluginTimelineItemProps<InspectionImagesData>) {
    return <InspectionImages key={JSON.stringify([props.host.id, props.agentId, props.item.data.text])} {...props} />;
  };
}

/** Optional public UI: older apps keep their native image rows. No daemon RPCs. */
export function registerInspectionImages(client: PluginClientContext): () => void {
  const Markdown = (HostUI as unknown as { Markdown?: MarkdownSurface }).Markdown;
  if (!Markdown || typeof client.addTimelineRenderer !== "function" ||
      typeof client.addTimelineTransformer !== "function") return () => {};
  const cleanups: Array<() => void | Promise<void>> = [];
  const cleanup = () => { for (const remove of cleanups.splice(0).reverse()) void remove(); };
  try {
    // Paseo 0.20.2's public Markdown reads absolute file images using the installation
    // host's runtime client. Timeline renderers supply PluginInstallationProvider.
    // Keep the original Markdown intact for native preview/lightbox and file access.
    cleanups.push(client.addTimelineRenderer({ kind: INSPECTION_IMAGES_KIND,
      version: INSPECTION_IMAGES_VERSION, schema: InspectionImagesDataSchema,
      Component: inspectionImagesRow(Markdown) }));
    cleanups.push(client.addTimelineTransformer({ id: "inspection-images",
      query: { itemType: "assistant_message" }, transform: transformInspectionImages }));
  } catch { cleanup(); }
  return cleanup;
}
