import React from "react";
import { act, create } from "react-test-renderer";
import { expect, it, vi } from "vitest";
vi.mock("react-native",()=>({View:"View",Text:"Text"}));
vi.mock("@getpaseo/plugin/client",()=>({useRpc:vi.fn(),openExternalUrl:vi.fn()}));
import { openExternalUrl } from "@getpaseo/plugin/client";
import { MarkdownPreview } from "../client/explorer/markdown-preview";
import { rootReadme, defaultReadmeState } from "../client/explorer/default-readme";
import { initialState, openFile } from "../client/explorer/state";
it("renders headings lists links code without HTML or remote images",async()=>{
 let ui:any; await act(async()=>{ui=create(<MarkdownPreview theme={{colors:{foreground:"white",accent:"blue",surface2:"gray",border:"gray"}} as any} text={'# Hello\n\n- one\n- two\n\n[Link](https://example.com)\n\n```js\nconst x = 1\n```\n\n<script>alert(1)</script>\n\n![image](https://example.com/image.png)\n\n[bad](javascript:alert(1))'} />)});
 expect(ui.root.findAllByProps({accessibilityRole:"header"})).toHaveLength(1);
 expect(ui.root.findAllByType("Image")).toHaveLength(0);
 expect(ui.root.findAllByProps({accessibilityRole:"link"})).toHaveLength(2);
 expect(openExternalUrl).not.toHaveBeenCalled();
 await act(async()=>{ui.root.findAllByProps({accessibilityRole:"link"})[0].props.onPress()});
 expect(openExternalUrl).toHaveBeenCalledWith("https://example.com");
 expect(JSON.stringify(ui.toJSON())).toContain('const x = 1');
 expect(JSON.stringify(ui.toJSON())).toContain('<script>');
 await act(async()=>ui.unmount());
});
it("prefers exact root README and deterministic case fallback, excludes folders and missing files",()=>{
 expect(rootReadme([{name:"readme.md",kind:"file"},{name:"README.md",kind:"file"}])).toBe("README.md");
 expect(rootReadme([{name:"readme.md",kind:"file"},{name:"Readme.md",kind:"file"}])).toBe("Readme.md");
 expect(rootReadme([{name:"README.md",kind:"folder"}])).toBeNull();
});
it("preserves user selection during async discovery and restored tabs across project scopes",()=>{
 const original=initialState();
 expect(defaultReadmeState(original,original,"README.md").active).toBe("README.md");
 const manual=openFile(original,"manual.ts");
 expect(defaultReadmeState(manual,original,"README.md")).toBe(manual);
 const closed={...original}; expect(defaultReadmeState(closed,original,"README.md")).toBe(closed);
 const restored=openFile(initialState(),"other.md"); expect(defaultReadmeState(restored,restored,"README.md")).toBe(restored);
 const other=initialState(); expect(defaultReadmeState(other,original,"README.md")).toBe(other);
});
