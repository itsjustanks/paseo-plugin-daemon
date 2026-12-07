// Visual roles shared by the host pages, Connectors, Skills and Memories.
export const TYPE = {
  page: { fontSize: 30, lineHeight: 38, fontWeight: "600", letterSpacing: -0.7 },
  tabTitle: { fontSize: 22, lineHeight: 29, fontWeight: "600", letterSpacing: -0.35 },
  section: { fontSize: 18, lineHeight: 25, fontWeight: "600", letterSpacing: -0.2 },
  lead: { fontSize: 16, lineHeight: 24 },
  item: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
  body: { fontSize: 15, lineHeight: 23 },
  secondary: { fontSize: 14, lineHeight: 20 },
  small: { fontSize: 13, lineHeight: 18 },
  mono: { fontSize: 13, lineHeight: 19, fontFamily: "monospace" },
  figure: { fontSize: 28, lineHeight: 34, fontWeight: "600", letterSpacing: -0.45 },
  sidebarPlus: { fontSize: 18, lineHeight: 20 },
  control: { fontSize: 14, lineHeight: 20, fontWeight: "600" },
} as const;

export const SPACE = { hair: 2, xs: 4, sm: 8, row: 12, md: 16, card: 20, section: 24 } as const;
export const RADIUS = { card: 12, control: 8, pill: 999 } as const;
export const PAGE_CONTENT_WIDTH = 980;

export const actionLayout = {
  alignSelf: "flex-start", minHeight: 44, minWidth: 0, maxWidth: "100%", flexShrink: 1,
  flexDirection: "row", alignItems: "center", justifyContent: "center",
  borderRadius: RADIUS.control, paddingHorizontal: SPACE.row,
  paddingVertical: SPACE.sm, gap: SPACE.sm,
} as const;

// Leave room for names in a narrow Paseo sidebar even on long subagent chains.
export function treeIndent(depth: number) {
  return Math.min(depth, 4) * SPACE.sm;
}
