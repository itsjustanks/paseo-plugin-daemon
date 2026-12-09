import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { test } from "node:test";
import * as query from "@tanstack/react-query";
import { createContext, createElement, useContext, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const { QueryClient, QueryClientProvider } = query;
const require = createRequire(import.meta.url);
let agentStatus = null;
let agentAttentionReason = null;
let agentActivity;
let agentUpdated;
const agentRefs = [];
let nativeRevision=0;
const nativeListeners=new Set();
const subscribeNative=listener=>{nativeListeners.add(listener);return()=>nativeListeners.delete(listener);};
function publishNative(){nativeRevision++;for(const listener of nativeListeners)listener();}
let focusedComposers = [];
let onAssistantChange;
let sidebarSettings;
let updateBot;
const opened = { kind: "agent", id: "agent", hostId: "host", key: '["host","agent"]' };
const pressHandlers = new Map();
const pressStyles = new Map();
const requests = [];
const fixture = { id: "primary", name: "Ally", portrait: "riverStone", color: "#80B9E8", hostId: "host", hostLabel: "Host" };
const hostSummaries = [{ serverId: "host", label: "Host", status: "online" }];
const layouts = { compact: false, platform: "web" };
const theme = { colors: { foreground: "#282828", foregroundMuted: "#555", surface0: "#fff", surface1: "#eee",
  surface2: "#ddd", accent: "#A04933", accentForeground: "#fff" } };
const translator = (key) => key;
const element = (tag) => ({ children, accessibilityLabel, accessibilityState, "aria-selected": selected, testID }) => createElement(tag, {
  "aria-label": accessibilityLabel, "aria-selected": selected ?? accessibilityState?.selected, "data-testid": testID,
}, children);
const HeaderFrame = createContext(false);
const cache = new QueryClient();
cache.setQueryData(["assistants", "list"], { bots: [fixture] });
const stubs = {
  react: { ...require("react"), useState(initial) {
    const state = useState(initial);
    if (sidebarSettings && initial === null) return [sidebarSettings.value, (value) => { sidebarSettings.value = value; }];
    return state;
  } },
  "@tanstack/react-query": query,
  "@getpaseo/plugin": {...require("@getpaseo/plugin"),defineSubscription:value=>value},
  "@getpaseo/plugin/client": {
    defineTranslations: () => ({ message: translator }),
    useTranslation: () => ({ t: translator, locale: "en" }),
    useRpc: () => async (request) => {
      requests.push(request);
      if (request.op === "update" && updateBot) return updateBot(request);
      return request.op === "open" ? { agent: opened } : { bots: [fixture] };
    },
    useAgent: (ref, select) => {
      require("react").useSyncExternalStore(subscribeNative,()=>nativeRevision,()=>nativeRevision);
      agentRefs.push(ref);
      return (typeof ref === "string" ? ref : ref.id) === opened.id && (agentStatus || agentActivity || agentUpdated) ? select({
        status: agentStatus, attentionReason: agentAttentionReason, requiresAttention: agentAttentionReason !== null, lastActivityAt:agentActivity,updatedAt:agentUpdated,
      }) : null;
    },
    useComposers: () => focusedComposers,
    useHosts: () => hostSummaries,
    useSubscription: (_, __, listener) => {
      onAssistantChange = listener;
      return { status: "live" };
    },
  },
  "@getpaseo/plugin/client/ui": {
    Modal: Object.assign(({ title, children }) => createElement("section", { "aria-label": title }, children), {
      Content: element("div"),
    }),
    ScrollView: element("section"),
    SettingsCard: element("section"),
    SettingsSwitch: element("button"),
    TextInput: element("input"),
    Icon: () => null,
    // The host's kit calls useSidebarItemFrame, which throws in a sidebar view or screen.
    SidebarRow: () => { throw new Error("SidebarRow must render inside a sidebar item"); },
    SidebarSeparator: () => {
      if (!useContext(HeaderFrame)) throw new Error("SidebarSeparator must render inside a sidebar item");
      return createElement("hr");
    },
  },
  "react-native": { Platform: { OS: "web" }, useWindowDimensions: () => ({ width: 1440, height: 960 }),
    View: element("div"), ScrollView: element("div"), Text: element("span"), ActivityIndicator: element("span"),
    Animated: { View: element("div"), Value: class { interpolate() { return "0deg"; } } },
    Pressable: ({ onPress, ...props }) => {
    pressHandlers.set(props.accessibilityLabel, onPress);
    const style = typeof props.style === "function" ? props.style({pressed: false}) : props.style;
    pressStyles.set(props.accessibilityLabel, style);
    return element("button")(props);
  } },
};
const modules = new Map();
function loadModule(path) {
  const file = [path, path + ".ts", path + ".tsx"].find((candidate) => ts.sys.fileExists(candidate));
  if (!file) throw new Error("Missing plugin source: " + path);
  if (modules.has(file)) return modules.get(file).exports;
  const module = { exports: {} };
  modules.set(file, module);
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
    fileName: file,
  });
  const resolveImport = (name) => name.startsWith(".") ? loadModule(resolve(dirname(file), name)) : stubs[name] ?? require(name);
  new Function("require", "module", "exports", outputText)(resolveImport, module, module.exports);
  return module.exports;
}

test("registers Bots management and chat contributions", () => {
  const contribute = loadModule(resolve(import.meta.dirname, "../index.client")).default;
  const registered = [];
  const client = new Proxy({
    paseo: { hosts: { list: async () => ({ self: { serverId: "registration-test" }, hosts: [] }) } },
    subscribe: () => Object.assign(() => {}, { ready: Promise.resolve() }),
  }, {
    get: (target, name) => target[name] ?? ((contribution) => {
      registered.push([name, contribution.id ?? contribution.kind]);
    }),
  });
  contribute(client);
  assert.deepEqual(registered, [["addSidebarHeaderItem", "paseo-bot"], ["addScreen", "bots"], ["addCommandCenterItem", "open-bots"], ["addSettingsScreen", "approvals"],
    ["addScreen", "open-chat"], ["addTimelineRenderer", "bot-schedule-result"], ["addTimelineRenderer", "bot-change-review"], ["addAttachmentSource", "bot-delegation"], ["addComposerItem", "bot-delegation"], ["addTimelineRenderer", "bot-delegation-started"], ["addTimelineTransformer", "bot-delegation-receipt"]]);
});

test("removes the native assistant header when the plugin disconnects", () => {
  const contribute = loadModule(resolve(import.meta.dirname, "../index.client")).default;
  const removed = [];
  const client = new Proxy({
    subscribe: () => Object.assign(() => {}, { ready: Promise.resolve() }),
  }, { get: (target, name) => name === "paseo" ? undefined :
    target[name] ?? (item => () => removed.push([name, item.id])) });
  const close = contribute(client);
  close();
  assert.deepEqual(removed.filter(([name]) => name === "addSidebarHeaderItem"),
    [["addSidebarHeaderItem", "paseo-bot"]]);
});

function renderSidebar(options = {}, client = cache) {
  const { AssistantSidebar } = loadModule(resolve(import.meta.dirname, "../client/sidebar"));
  return renderToStaticMarkup(createElement(HeaderFrame.Provider, { value: options.nativeHeader === true }, createElement(QueryClientProvider, { client },
    createElement(AssistantSidebar, {
      theme, layout: layouts, host: { id: "host", label: "Host" }, currentScreen: null, openScreen() {}, ...options,
    }),
  )));
}

test("only the sidebar header separates the assistant from preceding destinations", () => {
  const header = renderSidebar({ nativeHeader: true });
  assert.match(header, /data-testid="assistant-header-divider"><hr\/?><\/div><div data-testid="assistant-entry"/);
  assert.doesNotMatch(renderSidebar(), /assistant-header-divider|<hr/);
});

test("renders the named bot row and its separate settings action", () => {
  assert.match(renderSidebar(), /Ally/);
});

test("the bot row offers a retry after a cold list failure", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retryOnMount: false } } });
  await assert.rejects(client.fetchQuery({ queryKey: ["assistants", "list"], queryFn: async () => {
    throw new Error("connection closed");
  } }), /connection closed/);
  const markup = renderSidebar({}, client);
  assert.match(markup, /Tap Paseo bot to retry/);
  assert.match(markup, /aria-label="Paseo bot"/);
});

test("a background host failure leaves cached assistants visible without a list error", () => {
  const client = new QueryClient();
  client.setQueryData(["assistants", "list"], {
    bots: [{ ...fixture, offline: true }], failedHosts: [{ id: "host", label: "Host" }],
  });
  const markup = renderSidebar({}, client);
  assert.match(markup, /aria-label="Ally"/);
  assert.match(markup, /offline/);
  assert.doesNotMatch(markup, /hostListFailed|retry|aria-label="loading"/);
});

test("a fresh sidebar cache restores the last successful list from local storage", () => {
  const { connectAssistantHost } = loadModule(resolve(import.meta.dirname, "../client/data"));
  const stored = new Map();
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
  } });
  const { cache: firstSession, disconnect } = connectAssistantHost({});
  const key = ["assistants", "list"];
  try {
    firstSession.setQueryData(key, {
      bots: [{ ...fixture, primary: true, agentId: null, role: "Private instructions", running: true }],
      registeredHostIds: ["host"],
    });
    const markup = renderSidebar({}, new QueryClient());
    assert.match(markup, /aria-label="Ally · settings"/);
    assert.doesNotMatch(markup, /aria-label="loading"|paseo-bot-status-running/);
    assert.doesNotMatch([...stored.values()].join(), /Private instructions/);
    assert.doesNotMatch(renderSidebar({ host: { id: "another-host", label: "Other" } }, new QueryClient()), /Ally/);

    firstSession.setQueryData(key, { bots: [], registeredHostIds: ["host"] });
    const empty = renderSidebar({}, new QueryClient());
    assert.doesNotMatch(empty, /Ally|aria-label="loading"/);
  } finally {
    disconnect();
    firstSession.removeQueries({ queryKey: key });
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else delete globalThis.localStorage;
  }
});

test("uses the selected Bot's host alias when two hosts share a machine name and Bot ID", () => {
  const key = ["assistants", "list"];
  sidebarSettings = { value: null };
  const remote = { ...fixture, name: "Remote Ally", agentId: "existing-chat", portrait: "pudding", hostId: "remote" };
  const details = ["assistants", remote.id, "details", remote.hostId];
  hostSummaries.push({ serverId: "remote", label: "公司", status: "online" });
  try {
    cache.setQueryData(key, { bots: [fixture, remote] });
    cache.setQueryData(details, { bot: remote });
    renderSidebar({ layout: { compact: true, platform: "ios" } });
    pressHandlers.get("Remote Ally · settings")();
    const markup = renderSidebar();
    assert.match(markup, /aria-label="Remote Ally · 公司"/);
    assert.match(markup, /aria-label="pudding" aria-selected="true"/);
  } finally {
    sidebarSettings = undefined;
    hostSummaries.pop();
    cache.removeQueries({ queryKey: details });
    cache.setQueryData(key, { bots: [fixture] });
  }
});

test("shows running, then unread completion, then no badge after viewing", () => {
  const key = ["assistants", "list"];
  const bot = { ...fixture, agentId: opened.id, unread: { id: "turn", failed: false } };
  try {
    cache.setQueryData(key, { bots: [bot] });
    agentStatus = "initializing";
    assert.doesNotMatch(renderSidebar(), /paseo-bot-status-running/);
    assert.match(renderSidebar(), /paseo-bot-status-finished/);
    agentStatus = "running";
    assert.match(renderSidebar(), /paseo-bot-status-running/);
    assert.doesNotMatch(renderSidebar(), /paseo-bot-status-finished/);
    agentStatus = "idle";
    assert.match(renderSidebar(), /paseo-bot-status-finished/);
    cache.setQueryData(key, { bots: [{ ...bot, unread: undefined }] });
    assert.doesNotMatch(renderSidebar(), /paseo-bot-status-/);
  } finally {
    cache.setQueryData(key, { bots: [fixture] });
    agentStatus = null;
  }
});

test("a mobile Bot with a review waiting shows the pending light until the last draft is resolved", () => {
  const key = ["assistants", "list"];
  try {
    cache.setQueryData(key, { bots: [{ ...fixture, agentId: opened.id }] });
    agentStatus = "running";
    const layout = { compact: true, platform: "ios" };
    const reviewScopes = new Map([[opened.id, { draftIds: ["draft-one"] }]]);
    const waiting = renderSidebar({ layout, reviewScopes });
    assert.match(waiting, /aria-label="botPendingReview"[^>]*data-testid="paseo-bot-status-pending"/);
    assert.doesNotMatch(waiting, /paseo-bot-status-running/);
    assert.match(renderSidebar({ layout, reviewScopes: new Map() }), /paseo-bot-status-running-ring/);
    agentAttentionReason = "permission";
    assert.match(renderSidebar({ layout }), /aria-label="botPendingReview"[^>]*data-testid="paseo-bot-status-pending"/);
  } finally {
    cache.setQueryData(key, { bots: [fixture] });
    agentStatus = null;
    agentAttentionReason = null;
  }
});

test("a Bot row requests native chat navigation by agent reference", async () => {
  const events = [];
  const previousRequests = requests.length;
  renderSidebar({ openScreen: (request) => events.push(request) });
  pressHandlers.get("Ally")();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(requests.slice(previousRequests), [{ op: "open", id: fixture.id, hostId: "host" }, { op: "list", knownHostIds: ["host"] }]);
  assert.deepEqual(events, [{ screenId: "open-chat", params: { agentId: "agent", serverId: "host" } }]);
});


test("the permanent Paseo bot row opens the existing native ref directly", async () => {
  const openedRefs = [], screens = [];
  const markup = renderSidebar({navigateAgent: ref => openedRefs.push(ref), openScreen: screen => screens.push(screen)});
  assert.match(markup, /Ally/);
  assert.ok(pressHandlers.has("Ally") && !pressHandlers.has("Bots") && !pressHandlers.has("add"));
  pressHandlers.get("Ally")();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(openedRefs,[opened]);
  assert.deepEqual(screens,[]);
  assert.equal(pressHandlers.has("Manage bots"),false);
});

test("the separate settings action stays available on desktop, phone and touch", () => {
  const settings = "Ally · settings";
  renderSidebar();
  assert.equal(pressStyles.get(settings).opacity, 1);
  assert.equal(pressStyles.has("add"), false);
  try {
    focusedComposers = [{ agent: { metadata: { "personal-assistants.bot-id": fixture.id } } }];
    renderSidebar();
    assert.equal(pressStyles.get(settings).opacity, 1);
  } finally {
    focusedComposers = [];
  }
  renderSidebar({ layout: { compact: true, platform: "web" } });
  assert.equal(pressStyles.get(settings).opacity, 1);
  for (const platform of ["ios", "android"]) {
    renderSidebar({ layout: { compact: true, platform } });
    assert.equal(pressStyles.get(settings).opacity, 1);
  }
  const previousMatchMedia = globalThis.matchMedia;
  try {
    globalThis.matchMedia = (query) => ({ matches: query === "(hover: none) and (pointer: coarse)" });
    renderSidebar();
    assert.equal(pressStyles.get(settings).opacity, 1);
  } finally {
    if (previousMatchMedia) globalThis.matchMedia = previousMatchMedia;
    else delete globalThis.matchMedia;
  }
});

test("the shelf shows one primary assistant and preserves legacy records", () => {
  const key = ["assistants", "list"];
  const extra = Array.from({ length: 11 }, (_, index) => ({
    ...fixture, id: "bot-" + index, name: "Bot " + (index + 2),
  }));
  try {
    cache.setQueryData(key, { bots: [fixture, ...extra] });
    const markup = renderSidebar();
    assert.match(markup, /aria-label="Ally · settings"/);
    assert.equal(cache.getQueryData(key).bots.length, 12);
    for (const bot of extra) assert.ok(!markup.includes(`aria-label="${bot.name}"`), bot.name);
    assert.doesNotMatch(markup, /aria-label="(?:expandBots|collapseBots)"/);
  } finally {
    cache.setQueryData(key, { bots: [fixture] });
  }
});

test("a focused remote assistant selects only its own row when host-local IDs match", () => {
  const key = ["assistants", "list"];
  cache.setQueryData(key, { bots: [fixture, { ...fixture, hostId: "remote", name: "Remote Ally", agentId: "existing-chat" }] });
  try {
    focusedComposers = [{ agent: { metadata: {
      "personal-assistants.bot-id": "primary", "personal-assistants.bot-host-id": "remote",
    } } }];
    const markup = renderSidebar();
    assert.match(markup, /aria-label="Remote Ally" aria-selected="true"/);
    assert.doesNotMatch(markup, /aria-label="Ally · settings"/);
  } finally {
    focusedComposers = [];
    cache.setQueryData(key, { bots: [fixture] });
  }
});

test("settings expose eight avatar presets and highlight the selected one", () => {
  const { AssistantSettings } = loadModule(resolve(import.meta.dirname, "../client/settings"));
  const { profile } = loadModule(resolve(import.meta.dirname, "../shared/bots"));
  cache.setQueryData(["assistants", fixture.id, "details", fixture.hostId], { bot: { ...fixture, portrait: "bean" } });
  const markup = renderToStaticMarkup(createElement(QueryClientProvider, { client: cache },
    createElement(AssistantSettings, { theme, onClose() {}, id: fixture.id, hostId: fixture.hostId }),
  ));
  for (const portrait of ["bean", "square", "cushion", "bun", "diamond", "arch", "riverStone", "pudding"]) {
    assert.ok(markup.includes(`aria-label="${portrait}"`), portrait);
    assert.equal(profile.parse({ name: "Ally", portrait }).portrait, portrait);
  }
  for (const portrait of ["capsule", "sprout", "pebble"]) {
    assert.ok(!markup.includes(`aria-label="${portrait}"`), portrait);
  }
  assert.equal(pressStyles.get("bean").borderColor, theme.colors.accent);
  assert.equal(pressStyles.get("square").borderColor, "transparent");
});

test("profile saves complete while their queries are still refreshing", async () => {
  const { useAssistantData } = loadModule(resolve(import.meta.dirname, "../client/data"));
  for (const input of [
    { op: "create", profile: { name: "New Bot" } },
    { op: "update", id: fixture.id, profile: { name: "Updated Bot" } },
  ]) {
    const client = new QueryClient();
    const refresh = Promise.withResolvers();
    const started = Promise.withResolvers();
    client.invalidateQueries = () => {
      started.resolve();
      return refresh.promise;
    };
    let change;
    function Probe() {
      ({ change } = useAssistantData());
      return null;
    }
    renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(Probe)));
    const saved = change(input);
    try {
      await started.promise;
      const result = await Promise.race([saved, new Promise((resolve) => setImmediate(resolve, "refresh still pending"))]);
      assert.deepEqual(result, { bots: [fixture] }, input.op);
    } finally {
      refresh.resolve();
      await saved;
    }
  }
});

test("the sidebar previews a pending Bot edit and keeps only confirmed changes", async () => {
  const { useAssistantData } = loadModule(resolve(import.meta.dirname, "../client/data"));
  const client = new QueryClient();
  const key = ["assistants", "list"];
  const peer = { ...fixture, hostId: "remote", name: "Remote Ally" };
  client.setQueryData(key, { bots: [fixture, peer] });
  let change;
  function Probe() {
    ({ change } = useAssistantData(true));
    return null;
  }
  renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(Probe)));
  for (const result of [{ error: "ASSISTANT_BUSY" }, { bot: { ...fixture, name: "Saved Bot" } }]) {
    const request = Promise.withResolvers();
    const started = Promise.withResolvers();
    updateBot = () => {
      started.resolve();
      return request.promise;
    };
    const saved = change({ op: "update", id: fixture.id, hostId: fixture.hostId, profile: { name: "Draft Bot" } });
    try {
      await started.promise;
      client.setQueryData(key, { bots: [fixture, peer] });
      const pending = renderSidebar({}, client);
      assert.match(pending, /aria-label="Draft Bot · settings"/);
      assert.doesNotMatch(pending, /aria-label="Remote Ally · settings"/);
      assert.equal(client.getQueryData(key).bots[0].name, "Ally");
      request.resolve(result);
      await saved;
      const settled = renderSidebar({}, client);
      assert.doesNotMatch(settled, /aria-label="Draft Bot · settings"/);
      assert.ok(settled.includes(`aria-label="${result.bot?.name ?? "Ally"} · settings"`));
    } finally {
      request.resolve(result);
      await saved;
      updateBot = undefined;
    }
  }
});


test("the sidebar selects the bot whose native chat is focused", () => {
  const key = ["assistants", "list"];
  const second = { ...fixture, id: "second", name: "Launch Desk", agentId: "launch-agent" };
  cache.setQueryData(key, { bots: [{ ...fixture, agentId: "main-agent" }, second] });
  try {
    focusedComposers = [{ agent: { metadata: { "personal-assistants.bot-id": fixture.id } } }];
    assert.match(renderSidebar(), /aria-label="Ally" aria-selected="true"/);

    focusedComposers = [{ agent: { metadata: { "personal-assistants.bot-id": second.id } } }];
    const otherBot = renderSidebar();
    assert.doesNotMatch(otherBot, /aria-label="Launch Desk"/);
    assert.match(otherBot, /aria-label="Ally" aria-selected="false"/);

    focusedComposers = [{ agent: { metadata: {} } }];
    assert.doesNotMatch(renderSidebar(), /aria-selected="true"/);

    const tabWaiting = { ...fixture, agentId: "main-agent", waiting: true };
    cache.setQueryData(key, { bots: [tabWaiting, second] });
    assert.match(renderSidebar(), /aria-label="botPendingReview"[^>]*data-testid="paseo-bot-status-pending"/);

    cache.setQueryData(key, { bots: [{ ...fixture, agentId: "main-agent" }, second] });
    const tabReviewScopes = new Map([["new-tab-agent", { botId: fixture.id, draftIds: ["draft-tab"] }]]);
    assert.match(renderSidebar({ reviewScopes: tabReviewScopes }), /aria-label="botPendingReview"[^>]*data-testid="paseo-bot-status-pending"/);
  } finally {
    focusedComposers = [];
    cache.setQueryData(key, { bots: [fixture] });
  }
});

test("a task event refreshes only the tasks of the changed bot", () => {
  const list = ["assistants", "list"];
  const tasks = ["assistants", fixture.id, "tasks"];
  const otherTasks = ["assistants", "other", "tasks"];
  const details = ["assistants", fixture.id, "details"];
  for (const key of [tasks, otherTasks, details]) cache.setQueryData(key, {});
  try {
    renderSidebar();
    onAssistantChange({ changed: true, target: { id: fixture.id, area: "tasks" } });
    assert.equal(cache.getQueryState(tasks).isInvalidated, true);
    for (const key of [list, otherTasks, details]) assert.equal(cache.getQueryState(key).isInvalidated, false);
  } finally {
    for (const key of [tasks, otherTasks, details]) cache.removeQueries({ queryKey: key });
    cache.setQueryData(list, { bots: [fixture] });
  }
});

test("combines host snapshots consistently when the contribution switches hosts", async () => {
  const { fetchAssistantList } = loadModule(resolve(import.meta.dirname, "../client/data"));
  const home = { ...fixture, name: "Home Ally", hostId: "home" };
  const office = { bots: [fixture, home], reachableHostIds: ["host", "home"], registeredHostIds: ["host", "home"] };
  const homeOnly = { bots: [home], reachableHostIds: ["home"], registeredHostIds: ["home"] };
  const configuredHosts = [...hostSummaries, { serverId: "home", label: "Home", status: "online" }];
  const calls = new Map([["host", async () => office], ["home", async () => homeOnly]]);
  const officeResult = await fetchAssistantList(calls, configuredHosts);
  const homeResult = await fetchAssistantList(new Map([...calls].reverse()), configuredHosts, officeResult);
  assert.deepEqual(homeResult, officeResult);
  assert.deepEqual(homeResult.bots.map(({ name }) => name), ["Ally", "Home Ally"]);

  // The owner's empty list is authoritative even if a peer still has its cached row.
  calls.set("home", async () => ({ ...homeOnly, bots: [] }));
  assert.deepEqual((await fetchAssistantList(calls, configuredHosts, homeResult)).bots.map(({ name }) => name), ["Ally"]);

  calls.set("host", async () => { throw new Error("connection closed"); });
  const partial = await fetchAssistantList(calls, configuredHosts, officeResult);
  assert.deepEqual(partial.bots.map(({ name, offline }) => [name, offline]), [["Ally", true]]);
});


test("activity comes only from a valid native chat timestamp, with no missing or future substitute",()=>{
  const {assistantActivity}=loadModule(resolve(import.meta.dirname,"../client/sidebar"));
  const now=Date.parse("2026-12-08T12:00:00Z");
  for(const invalid of [undefined,null,"","not-a-date","2026-12-09T12:00:00Z",123,{}]) assert.equal(assistantActivity(invalid,now),null);
  const valid=assistantActivity("2026-12-08T11:03:00Z",now);
  assert.equal(valid.label,new Date("2026-12-08T11:03:00Z").toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"}));
  assert.equal(valid.full,new Date("2026-12-08T11:03:00Z").toLocaleString());
});

test("cached names survive offline and missing IDs never become labels or native chat lookups",()=>{
  const key=["assistants","list"];
  try {
    for(const agentId of [null,undefined,""]) {
      cache.setQueryData(key,{bots:[{...fixture,agentId,offline:true}]});agentRefs.length=0;
      const markup=renderSidebar({navigateAgent(){}});
      assert.match(markup,/aria-label="Ally"/);assert.doesNotMatch(markup,/Last activity|Last known activity|Here's your bot/);
      assert.equal(agentRefs.length,0);assert.doesNotMatch(markup,/aria-label="primary"/);
    }
    cache.setQueryData(key,{bots:[{...fixture,name:"",agentId:null}]});
    assert.match(renderSidebar(),/aria-label="Paseo bot"/);
  } finally {cache.setQueryData(key,{bots:[fixture]});}
});

test("the mounted shelf follows saved profile and native chat changes without polling or duplicate rows",async()=>{
  const {act,create}=require("react-test-renderer");
  const {AssistantSidebar}=loadModule(resolve(import.meta.dirname,"../client/sidebar"));
  const previousAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const client=new QueryClient({defaultOptions:{queries:{staleTime:Infinity,refetchOnMount:false,retry:false}}});
  const key=["assistants","list"],saved={...fixture,agentId:opened.id};
  client.setQueryData(key,{bots:[saved]});agentStatus="idle";agentActivity="2026-12-01T10:00:00Z";
  let ui;
  const shelfLabels=()=>ui.root.findAll(node=>node.type==="button" && node.props["aria-selected"]!==undefined).map(node=>node.props["aria-label"]);
  const activityLabels=()=>ui.root.findAll(node=>node.type==="span" && /^Last (?:(?:known )?activity|updated):/.test(node.props["aria-label"]??"")).map(node=>node.props["aria-label"]);
  try {
    await act(async()=>{ui=create(createElement(QueryClientProvider,{client},createElement(AssistantSidebar,{theme,layout:layouts,host:{id:"host",label:"Host"},openScreen(){},navigateAgent(){}})));});
    assert.deepEqual(shelfLabels(),["Ally"]);assert.equal(activityLabels().length,1);
    const openButton = ui.root.find(node => node.type === "button" && node.props["aria-label"] === "Ally");
    assert.equal(openButton.findAll(node => node.type === "span" && node.props["aria-label"] === activityLabels()[0]).length, 1);
    assert.equal(openButton.findAll(node => node.type === "button" && node !== openButton).length, 0);
    const first=activityLabels()[0];
    await act(async()=>{agentUpdated="2026-12-03T11:00:00Z";publishNative();});
    assert.equal(activityLabels()[0],first); // native activity takes precedence
    await act(async()=>{agentActivity=undefined;publishNative();});
    assert.match(activityLabels()[0],/^Last updated:/);
    await act(async()=>{agentUpdated=new Date(Date.now()+86400000).toISOString();publishNative();});
    assert.equal(activityLabels().length,0);
    agentUpdated=undefined;
    await act(async()=>{client.setQueryData(key,{bots:[{...saved,name:"Launch Desk"}]});await new Promise(resolve=>setTimeout(resolve,10));});
    assert.deepEqual(shelfLabels(),["Launch Desk"]);
    await act(async()=>{agentActivity="2026-12-02T11:00:00Z";publishNative();});
    assert.equal(activityLabels().length,1);assert.notEqual(activityLabels()[0],first);
    for(const value of [undefined,"invalid",new Date(Date.now()+86400000).toISOString()]) {
      await act(async()=>{agentActivity=value;publishNative();});assert.equal(activityLabels().length,0);
    }
    await act(async()=>{agentActivity="2026-12-02T11:00:00Z";publishNative();client.setQueryData(key,{bots:[{...saved,name:"Launch Desk",offline:true}]});await new Promise(resolve=>setTimeout(resolve,10));});
    assert.deepEqual(shelfLabels(),["Launch Desk"]);assert.match(activityLabels()[0],/^Last known activity:/);
  } finally {
    if(ui)await act(async()=>ui.unmount());client.clear();agentStatus=null;agentActivity=undefined;agentUpdated=undefined;
    globalThis.IS_REACT_ACT_ENVIRONMENT=previousAct;
  }
});


test("the shelf paints a full solid avatar while preserving the selected face on every surface", () => {
  const { Portrait } = loadModule(resolve(import.meta.dirname, "../client/ui"));
  const { SIDEBAR_AVATAR } = loadModule(resolve(import.meta.dirname, "../shared/sidebar-avatar"));
  const { avatarBackingColor } = loadModule(resolve(import.meta.dirname, "../client/avatar-color"));
  for (const portrait of ["bean", "square", "cushion", "bun", "diamond", "arch", "riverStone", "pudding"]) {
    for (const color of ["#80B9E8", "#15231D"]) {
      const bot = { portrait, color };
      const plain = Portrait({ bot, size: SIDEBAR_AVATAR.size });
      const avatar = Portrait({ bot, size: SIDEBAR_AVATAR.size, avatar: {surface: theme.colors.surface1, foreground: theme.colors.foreground} });
      assert.equal(avatar.props.style.backgroundColor, avatarBackingColor(color, theme.colors.surface1, theme.colors.foreground));
      assert.notEqual(avatar.props.style.backgroundColor, color);
      assert.equal(avatar.props.style.borderRadius, SIDEBAR_AVATAR.size/2);
      assert.equal(avatar.props.style.flexShrink, 0);
      assert.equal(plain.props.style.backgroundColor, undefined);
      // The saved body, rotation and contrasting face are identical, not stretched
      // or replaced by a generic icon when displayed over the shelf's backing.
      assert.deepEqual(avatar.props.children, plain.props.children);
    }
  }
  assert.match(renderSidebar(), /data-testid="assistant-avatar"/);
});
