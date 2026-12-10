import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { SkillSchema } from "../shared/memories/skill-contracts";
import { FindingSchema } from "../shared/memories/contracts";
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const state = vi.hoisted(() => ({ inventory: {} as any, detail: vi.fn(), rpc: vi.fn(), settings: { status: "error" } as any, native: false, openCategories: vi.fn() }));
vi.mock("@getpaseo/plugin/client", () => ({ useRpc: () => state.rpc, useSettings: () => state.settings }));
vi.mock("react-native", () => Object.fromEntries(["View", "Text"].map(name => [name, (p: any) => React.createElement(name, p, p.children)])));
vi.mock("../client/memories/ui", () => {
  const box = (p: any) => <div>{p.title}{p.children}</div>;
  const action = (p: any) => <button {...p}>{p.label}</button>;
  return {
    ...Object.fromEntries(["Screen", "TokensProvider", "Card", "Disclosure", "HeroCard", "Notice", "SectionTitle", "SubPageTop", "TabLine", "Meta", "Tag", "Accordion", "AccordionItem", "ErrorText", "StatusLine", "NumberedStep", "QuietLine", "CodeBlock"].map(name => [name, box])),
    Button: action, Link: action, ConfirmLink: action, CopyLink: action,
    Divider: () => null, Header: box,
    Row: (p: any) => <article><button {...{ onPress: p.onPress } as any}>{p.title}</button>{p.subtitle}{p.meta}{p.trailing}</article>,
    PathText: (p: any) => <span>{p.path}</span>,
    Field: (p: any) => <input {...p}/>,
    Pills: (p: any) => <select aria-label={p.label} value={p.value} onChange={(e: any) => p.onChange(e.target.value)}>{p.options.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>,
    EmptyState: box, useHostToast: () => ({ show: vi.fn(), error: vi.fn() }),
    useTokens: () => ({ text: {}, color: {}, space: {} }), useUi: () => ({}),
  };
});
vi.mock("../client/memories/skills-data", () => ({
  useSkillsInventory: () => ({ data: state.inventory }), useSkillsRefresh: () => vi.fn(),
  useSkillDetail: (...args: any[]) => { state.detail(...args); return {}; },
}));
vi.mock("../client/memories/mode", () => ({ ModeProvider: ({ children }: any) => children, usePlain: () => true }));
vi.mock("../client/memories/data", () => ({ QueryState: () => null }));
vi.mock("../client/memories/navigation", () => ({ TabBarOf: () => null }));
vi.mock("../client/memories/about", () => ({ FlowSteps: () => null, Glossary: () => null }));
vi.mock("../client/memories/skills-help", () => ({ SkillsHelp: () => null }));
vi.mock("../client/memories/skills-usage", () => ({ SkillsUsage: () => null }));
vi.mock("../client/memories/skills-add", () => ({ AddSkill: ({ mode }: any) => <p>Existing catalog: {mode}</p> }));
vi.mock("../client/memories/skills-report", () => ({ SkillsResult: () => null }));
vi.mock("../client/memories/markdown", () => ({ Markdown: () => null }));
vi.mock("../client/memories/screens", () => ({ canOpenScreen: () => false, screenParamsOn: () => state.native, openSkillCategorySettings: () => state.openCategories(), openScreenById: vi.fn() }));
vi.mock("../client/memories/finding-groups", () => ({ GroupedFindings: ({ findings, renderRow }: any) => <>{findings.map((f: any) => <div key={f.id}>{renderRow(f, { grouped: true, first: false })}</div>)}</> }));
import { SkillsSurface } from "../client/memories/skills-surface";

const skill = (id: string, scope: string, description = "Useful instructions") => SkillSchema.parse({ id, scope, name: `${scope}-skill`, folder: id, description, path: `/skills/${id}`, locations: [], provenance: "by-hand", access: "editable", files: 1, bytes: 10, listing: { claude: 1, codex: 1 }, can: {}, readBy: ["claude"] });
const fixture = () => ({ skills: [skill("u", "user", ""), skill("p", "project"), skill("m", "managed")], findings: [FindingSchema.parse({ id: "broken", kind: "broken-link", message: "Link target no longer exists", detail: "/skills/broken" })], checked: [], notes: [], home: "/home/test" });
const props = { host: { id: "test" }, theme: {}, layout: { compact: true } } as any;
const press = async (ui: ReactTestRenderer, label: string) => act(async () => { ui.root.findAll(n => n.type === "button" && n.children.join("") === label)[0].props.onPress(); });

it("navigates installed user skills, project filter, Sections and existing Catalog without fetching skill bodies", async () => {
  state.inventory = fixture(); state.detail.mockClear(); state.rpc.mockClear();
  const routes: any[] = []; let ui!: ReactTestRenderer;
  await act(async () => { ui = create(<SkillsSurface {...props} params={{ tab: "sections" }} onRoute={p => routes.push(p)}/>); });
  expect(JSON.stringify(ui.toJSON())).toContain("Saved sections are unavailable");
  expect(JSON.stringify(ui.toJSON())).toContain("Unclassified");
  await press(ui, "Installed user skills");
  expect(routes.at(-1)).toEqual({ tab: "skills", scope: "user" });
  expect(JSON.stringify(ui.toJSON())).toContain("user-skill");
  expect(JSON.stringify(ui.toJSON())).not.toContain("project-skill");
  await act(async () => { ui.root.findAllByType("select")[0].props.onChange({ target: { value: "project" } }); });
  expect(routes.at(-1)).toEqual({ tab: "skills", scope: "project" });
  expect(JSON.stringify(ui.toJSON())).toContain("project-skill");
  expect(JSON.stringify(ui.toJSON())).not.toContain("user-skill");
  await press(ui, "Sections");
  await act(async () => { ui.root.findByType("select").props.onChange({ target: { value: "other" } }); });
  expect(routes.at(-1)).toEqual({ tab: "sections", scope: "other" });
  expect(JSON.stringify(ui.toJSON())).toContain("managed-skill");
  await press(ui, "Addable skills");
  expect(routes.at(-1)).toEqual({ tab: "add", add: "catalog" });
  expect(JSON.stringify(ui.toJSON())).toContain("Existing catalog");
  expect(state.detail).not.toHaveBeenCalled(); expect(state.rpc).not.toHaveBeenCalled();
  await act(async () => ui.unmount());
});

it("Problems exposes reasons and paths, filters by scope, and opens the affected entry", async () => {
  state.inventory = fixture(); state.detail.mockClear();
  const routes: any[] = []; let ui!: ReactTestRenderer;
  await act(async () => { ui = create(<SkillsSurface {...props} params={{ tab: "problems" }} onRoute={p => routes.push(p)}/>); });
  let rendered = JSON.stringify(ui.toJSON());
  expect(rendered).toContain("no description"); expect(rendered).toContain("/skills/u");
  expect(rendered).toContain("Link target no longer exists"); expect(rendered).toContain("/skills/broken");
  await act(async () => { ui.root.findByType("select").props.onChange({ target: { value: "project" } }); });
  expect(JSON.stringify(ui.toJSON())).toContain("No problems reported in this scope");
  await act(async () => { ui.root.findByType("select").props.onChange({ target: { value: "user" } }); });
  expect(JSON.stringify(ui.toJSON())).not.toContain("Link target no longer exists");
  expect(state.detail).not.toHaveBeenCalled();
  await press(ui, "Open skill");
  expect(routes.at(-1)).toEqual({ tab: "skills", skill: "u", scope: "user" });
  await act(async () => ui.unmount());
});

it("saved topic subsections show duplicate names at exact account locations and preserve context on detail/back", async () => {
  state.settings = { status: "ready", values: { categories: { deploy: { section: "Development", subsection: "Delivery" } } } };
  state.native = true; state.openCategories.mockClear(); state.detail.mockClear(); state.rpc.mockClear();
  const user = skill("u", "user"); user.name = "deploy";
  user.locations = [
    { path: "/accounts/a/skills/deploy", root: "claude-user", accountId: "a", link: true },
    { path: "/accounts/b/skills/deploy", root: "claude-user", accountId: "b", link: true },
  ];
  const duplicate = { ...user, id: "second", path: "/skills/second", locations: [] };
  state.inventory = { ...fixture(), skills: [user, duplicate, skill("unknown", "user")] };
  const routes: any[] = []; let ui!: ReactTestRenderer;
  await act(async () => { ui = create(<SkillsSurface {...props} params={{ tab: "sections", scope: "user", search: "deploy" }} onRoute={p => routes.push(p)}/>); });
  const rendered = JSON.stringify(ui.toJSON());
  expect(rendered).toContain("Development (2)"); expect(rendered).toContain("Delivery (2)");
  expect(rendered).toContain("/accounts/a/skills/deploy"); expect(rendered).toContain("/accounts/b/skills/deploy");
  expect(rendered).toContain("/skills/second"); expect(rendered).not.toContain("user-skill");
  expect(state.detail).not.toHaveBeenCalled(); expect(state.rpc).not.toHaveBeenCalled();
  await press(ui, "Open category classifier"); expect(state.openCategories).toHaveBeenCalledOnce();
  const target = ui.root.findAllByType("article").find(n => n.children.includes("/skills/second"))!;
  await act(async () => target.findByType("button").props.onPress());
  expect(routes.at(-1)).toEqual({ tab: "skills", skill: "second", scope: "user", search: "deploy", from: "sections" });
  const back = ui.root.findAll(n => n.type === "button" && String(n.props.label).startsWith("Back"))[0];
  await act(async () => back.props.onPress());
  expect(routes.at(-1)).toMatchObject({ tab: "sections", scope: "user", search: "deploy" });
  await act(async () => { ui.root.findByType("input").props.onChangeText(""); });
  expect(JSON.stringify(ui.toJSON())).toContain("Unclassified");
  await act(async () => ui.unmount());
  state.native = false; state.settings = { status: "error" };
});

it("ready older settings without categories still expose Unclassified without body reads", async () => {
  state.settings = { status: "ready", values: {} }; state.inventory = fixture(); state.detail.mockClear(); state.rpc.mockClear();
  let ui!: ReactTestRenderer;
  await act(async () => { ui = create(<SkillsSurface {...props} params={{ tab: "sections" }}/>); });
  const rendered = JSON.stringify(ui.toJSON());
  expect(rendered).toContain("Saved sections are unavailable"); expect(rendered).toContain("Unclassified");
  expect(rendered).not.toContain("Open category classifier");
  expect(state.detail).not.toHaveBeenCalled(); expect(state.rpc).not.toHaveBeenCalled();
  await act(async () => ui.unmount()); state.settings = { status: "error" };
});
