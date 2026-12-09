import { it, expect } from "vitest";
import { guestMarkdown } from "../server/guest-markdown";

it("keeps ordinary replies compact and renders structured assistant replies", () => {
  expect(guestMarkdown("The draft is ready.")).toBeUndefined();
  const result = guestMarkdown(["## Review", "", "3. **Check** the result", "", "```ts", "return value;", "```"].join("\n"));
  expect(result?.map(part => typeof part === "string" ? "text" : part.tag)).toEqual(["h4", "ol", "pre"]);
  expect(result?.[1]).toMatchObject({ start: 3, children: [{ tag: "li" }] });
  expect(result?.[2]).toEqual({ tag: "pre", children: [{tag:"code", children:["return value;"]}] });
});

it("retains chat frontmatter and represents links and literal HTML using text", () => {
  const parts = guestMarkdown("---\nname: report\n---\n\n[Release notes](https://example.invalid) and <details>Summary</details>");
  expect(JSON.stringify(parts)).toContain("name: report");
  expect(JSON.stringify(parts)).toContain("https://example.invalid");
  expect(JSON.stringify(parts)).toContain("<details>Summary</details>");
  expect(JSON.stringify(parts)).not.toContain('"tag":"a"');
});
