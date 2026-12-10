import { z } from "zod";

export const INSPECTION_IMAGES_KIND = "inspection-images";
export const INSPECTION_IMAGES_VERSION = 1;

// Stock provider-image-output encodes each path segment and escapes closing parentheses.
// Requiring that spelling avoids treating authored Markdown variants as synthetic output.
function localRasterSource(source: string): boolean {
  if (!source.startsWith("file:///") || source.startsWith("file:////")) return false;
  const path = source.slice(7).replace(/\\\)/g, ")");
  try {
    const decoded = decodeURIComponent(path);
    if (/[\u0000-\u001f\u007f\\]/.test(decoded) || !/\.(?:png|jpe?g|gif|webp|bmp|tiff?|avif|heic|heif)$/i.test(decoded)) return false;
    const parts = decoded.split("/");
    if (parts.slice(1).some((part) => !part || part === "." || part === "..")) return false;
    const canonical = parts.map((part, index) =>
      index === 1 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part),
    ).join("/").replace(/\)/g, "\\)");
    return source === `file://${canonical}`;
  } catch { return false; }
}

/** Only whole, anonymous stock sequences. Never trim, split prose, or claim partial blocks. */
export function inspectionImageSources(text: string): string[] | undefined {
  const block = /\n\n!\[Image\]\((file:\/\/\/(?:\\\)|[^\s\\)])+)\)\n\n/gy;
  const sources: string[] = [];
  let end = 0;
  while (end < text.length) {
    const match = block.exec(text);
    if (!match || !localRasterSource(match[1]!)) return undefined;
    sources.push(match[1]!);
    end = block.lastIndex;
  }
  return sources.length ? sources : undefined;
}

export const InspectionImagesDataSchema = z.object({
  text: z.string().refine((text) => inspectionImageSources(text) !== undefined),
});
export type InspectionImagesData = z.output<typeof InspectionImagesDataSchema>;

export function transformInspectionImages({ item }: { item: { type: string; text?: string } }) {
  // Synthetic provider outputs have exactly these two fields. Any ID/attachment/extra
  // provenance is reason to preserve the native row, even an empty or malformed ID.
  if (item.type !== "assistant_message" || typeof item.text !== "string" ||
      Object.keys(item).some((key) => key !== "type" && key !== "text") ||
      !inspectionImageSources(item.text)) return undefined;
  return { items: [{ type: "plugin" as const, kind: INSPECTION_IMAGES_KIND,
    version: INSPECTION_IMAGES_VERSION, data: { text: item.text } }] };
}
