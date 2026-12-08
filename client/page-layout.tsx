import { createContext, useContext, type ReactNode } from "react";
import { View } from "react-native";
import { PAGE_CONTENT_WIDTH, SPACE } from "./design";

const NestedPage = createContext(false);
export const useNestedPage = () => useContext(NestedPage);

/** A full-width page with the same content measure and gutters as Tools. */
export function PageLayout({ compact, children }: { compact: boolean; children: ReactNode }) {
  return <View style={{ flex: 1, minHeight: 0, minWidth: 0, width: "100%", alignSelf: "center",
    maxWidth: PAGE_CONTENT_WIDTH + SPACE.section * 2, paddingHorizontal: compact ? SPACE.md : SPACE.section,
    paddingTop: compact ? SPACE.md : SPACE.section, paddingBottom: SPACE.md, gap: SPACE.row }}>
    {children}
  </View>;
}

/** Nested screens keep their own scroll area and controls, while the parent owns gutters. */
export function PageSubview({ children }: { children: ReactNode }) {
  return <NestedPage.Provider value={true}><View style={{ flex: 1, minHeight: 0, minWidth: 0 }}>{children}</View></NestedPage.Provider>;
}
