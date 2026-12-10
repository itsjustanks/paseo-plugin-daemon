import { describe, expect, it } from "vitest";
import { InspectionImagesDataSchema, inspectionImageSources, transformInspectionImages } from "../shared/inspection-images";
const block = (source = "file:///tmp/inspection.png") => `\n\n![Image](${source})\n\n`;
const transform = (text: string, extra = {}) => transformInspectionImages({ item: { type: "assistant_message", text, ...extra } });

describe("anonymous stock image previews", () => {
  it.each(["png", "jpg", "jpeg", "gif", "webp", "bmp", "tif", "tiff", "avif", "heic", "heif", "PNG"])("accepts local raster %s", (extension) => {
    expect(transform(block(`file:///tmp/image.${extension}`))?.items).toHaveLength(1);
  });
  it.each(["file:///tmp/with%20spaces.png", "file:///C:/Temp/image.png", "file:///tmp/a(b\\).png", "file:///tmp/%E2%9C%93.png", "file:///tmp/image%23one.png"])("accepts stock encoding %s", (source) => {
    expect(inspectionImageSources(block(source))).toEqual([source]);
  });
  it("retains exact originals and one replacement for coalesced sequences, without mutating input", () => {
    const text = block() + block("file:///tmp/other.webp") + block();
    const input = Object.freeze({ type: "assistant_message", text });
    const result = transformInspectionImages({ item: input });
    expect(result?.items).toHaveLength(1);
    expect(result?.items[0]?.data).toEqual({ text });
    expect(inspectionImageSources(text)).toHaveLength(3);
    expect(transformInspectionImages({ item: input })).toEqual(result);
    expect(InspectionImagesDataSchema.safeParse(result?.items[0]?.data).success).toBe(true);
  });
  it.each([
    "", "![Image](file:///tmp/inspection.png)", block().trimStart(), block().trimEnd(),
    block().replaceAll("\n", "\r\n"), `${block()}\n`, ` ${block()}`, `${block()}prose`,
    `Before and after${block()}`, `${block()}\n\n![After](file:///tmp/after.png)\n\n`,
    `${block()}${block("https://example.test/image.png")}`, `${block()}${block().slice(0, -1)}`,
    block().replace("Image", "Before"), block().replace(")", ' "title")'),
    block("file://host/tmp/image.png"), block("file:////host/share/image.png"), block("/tmp/image.png"),
    block("https://example.test/image.png"), block("data:image/png;base64,AAAA"), block("blob:image.png"),
    block("file:///tmp/image.svg"), block("file:///tmp/image.png?query=1"), block("file:///tmp/image.png#part"),
    block("file:///tmp/with spaces.png"), block("file:///tmp/bad%ZZ.png"), block("file:///tmp/%00.png"),
    block("file:///tmp/../image.png"), block("file:///tmp//image.png"),
    block("file:///tmp/%2fimage.png"), block("file:///tmp/unescaped).png"), block("file:///tmp/image.png.exe"),
  ])("leaves non-stock, authored, mixed or malformed content untouched: %j", (text) => {
    expect(transform(text)).toBeUndefined();
    expect(InspectionImagesDataSchema.safeParse({ text }).success).toBe(false);
  });
  it.each(["messageId", "id", "clientMessageId", "attachments"])("preserves any %s provenance, including malformed IDs", (key) => {
    for (const value of ["authored", "", null, undefined, []]) expect(transform(block(), { [key]: value })).toBeUndefined();
  });
  it.each(["user_message", "tool_call", "reasoning"])("preserves %s items", (type) => {
    expect(transformInspectionImages({ item: { type, text: block() } })).toBeUndefined();
  });
});
