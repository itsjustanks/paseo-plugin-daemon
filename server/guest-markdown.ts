import { parseMarkdown, type Block, type Inline } from "../shared/memories/md-parse";

type Part = string | { tag: string; children: Part[]; start?: number };
const node = (tag: string, children: Part[]): Part => ({ tag, children });

function inline(parts: Inline[]): Part[] {
  return parts.map(part => {
    if (part.t === "text") return part.v;
    if (part.t === "br") return node("br", []);
    if (part.t === "code") return node("code", [part.v]);
    if (part.t === "link") return node("span", [...inline(part.c), " (" + part.href + ")"]);
    return node(part.t, inline(part.c));
  });
}

function block(part: Block): Part {
  switch (part.t) {
    case "heading": return node("h" + Math.min(6, part.level + 2), inline(part.c));
    case "paragraph": return node("p", inline(part.c));
    case "rule": return node("hr", []);
    case "code": return node("pre", [node("code", [part.v])]);
    case "quote": return node("blockquote", part.blocks.map(block));
    case "list": return {
      tag: part.ordered ? "ol" : "ul",
      ...(part.ordered ? { start: part.start } : {}),
      children: part.items.map(item => node("li", [
        ...(item.task ? [item.checked ? "☑ " : "☐ "] : []),
        ...item.blocks.map(block),
      ])),
    };
    case "table": return node("table", [
      node("thead", [node("tr", part.head.map(cell => node("th", inline(cell))))]),
      node("tbody", part.rows.map(row => node("tr", row.map(cell => node("td", inline(cell)))))),
    ]);
  }
}

/** Parse only the already redacted, bounded assistant text prepared for this share. */
export function guestMarkdown(text: string): Part[] | undefined {
  const parts = parseMarkdown(text, { frontmatter: false });
  if (parts.length === 1 && parts[0]?.t === "paragraph" && parts[0].c.every(p => p.t === "text")) return;
  return parts.length ? parts.map(block) : undefined;
}

// Runs in the standalone guest page, which has no Paseo SDK or React runtime.
export const guestMarkupScript = `
const guestTags = new Set(["p","h3","h4","h5","h6","span","br","hr","strong","em","del",
  "pre","code","blockquote","ol","ul","li","table","thead","tbody","tr","th","td"]);
function appendGuestMarkup(parent, parts) {
  for (const part of parts) {
    if (typeof part === "string") {
      parent.append(document.createTextNode(part));
      continue;
    }
    if (!part || !guestTags.has(part.tag) || !Array.isArray(part.children)) continue;
    const element = document.createElement(part.tag);
    if (part.tag === "ol" && Number.isInteger(part.start)) element.start = part.start;
    appendGuestMarkup(element, part.children);
    parent.append(element);
  }
}`;
