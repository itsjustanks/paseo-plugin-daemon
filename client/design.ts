// Visual roles shared by the host pages, Connectors, Skills and Memories.
export const TYPE = {
  page: { fontSize: 20, lineHeight: 26, fontWeight: "600", letterSpacing: -0.35 },
  tabTitle: { fontSize: 17, lineHeight: 23, fontWeight: "600", letterSpacing: -0.35 },
  section: { fontSize: 15, lineHeight: 21, fontWeight: "600", letterSpacing: -0.2 },
  lead: { fontSize: 14, lineHeight: 20 },
  item: { fontSize: 14, lineHeight: 20, fontWeight: "600" },
  body: { fontSize: 13, lineHeight: 18 },
  secondary: { fontSize: 13, lineHeight: 18 },
  small: { fontSize: 12, lineHeight: 17 },
  mono: { fontSize: 12, lineHeight: 17, fontFamily: "monospace" },
  figure: { fontSize: 22, lineHeight: 28, fontWeight: "600", letterSpacing: -0.45 },
  sidebarPlus: { fontSize: 18, lineHeight: 20 },
  control: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
} as const;

const compactType = {
  ...TYPE,
  section: { ...TYPE.section, fontSize: 17, lineHeight: 23 },
  body: { fontSize: 14, lineHeight: 20 },
  secondary: { fontSize: 14, lineHeight: 20 },
  control: { ...TYPE.control, fontSize: 14, lineHeight: 20 },
} as const;

export const typeForLayout = (compact: boolean) => compact ? compactType : TYPE;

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
  return Math.min(depth, 2) * 16 + Math.min(Math.max(depth - 2, 0), 2) * 4;
}

// The chat list uses a shared guide and disclosure column for every kind of child.
export const chatIndent = (depth: number) => Math.min(depth, 4) * 12;
