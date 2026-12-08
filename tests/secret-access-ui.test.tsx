import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { secretRequests, decideSecretRequest } from "../shared/secret-requests";
import { secretsReadiness } from "../shared/secrets-settings";

const api = vi.hoisted(() => ({ready: vi.fn(), list: vi.fn(), decide: vi.fn()}));
vi.mock("@getpaseo/plugin/client", () => ({
  useRpc: (contract: {name: string}) => ({
    [secretsReadiness.name]: api.ready, [secretRequests.name]: api.list, [decideSecretRequest.name]: api.decide,
  })[contract.name],
  useSettings: () => ({status:"ready", revision:"fixture", values:{enabled:true}}),
}));
vi.mock("react-native", () => ({Text:"Text", View:"View"}));
vi.mock("../client/feedback", () => ({Sheet: ({open, children}: any) => open ? children : null}));
vi.mock("../client/connectors/ui", () => ({
  Button: (props: object) => React.createElement("Button", props),
  useTokens: () => ({color:{}, text:{caption:{},body:{}}}),
}));

const { SecretAccess } = await import("../client/secret-access");
let ui: ReactTestRenderer;
let cache: QueryClient;
async function mount() {
  cache = new QueryClient({defaultOptions:{queries:{retry:false}}});
  await act(async () => { ui=create(<QueryClientProvider client={cache}><SecretAccess hostId="fixture" /></QueryClientProvider>); });
  await settle();
}
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 15)); });
async function press(label: string) {
  await act(async () => {await ui.root.findByProps({label}).props.onPress();});
}
afterEach(async () => {await act(async () => ui?.unmount());cache?.clear();vi.resetAllMocks();});

it("shows an enabled MCP failing to start and checks again without a credential decision", async () => {
  api.list.mockResolvedValue({requests:[]});
  api.ready.mockResolvedValueOnce({enabled:true,ready:false}).mockResolvedValue({enabled:true,ready:true});
  await mount();
  expect(JSON.stringify(ui.toJSON())).toContain("Enabled · MCP unavailable");
  await press("Manage access");
  await press("Check again");
  await settle();
  expect(ui.root.findAllByProps({label:"Check again"})).toHaveLength(0);
  expect(api.decide).not.toHaveBeenCalled();
});

it("requires a distinct review and sends one decision for two rapid approve presses", async () => {
  const id="a".repeat(64);
  const row={id,name:"SYNTHETIC_KEY",field:"value",purpose:"Check the fixture",expiresAt:Date.now()+60000};
  api.list.mockResolvedValueOnce({requests:[row]}).mockResolvedValue({requests:[]});
  api.ready.mockResolvedValue({enabled:true,ready:true});
  await mount(); await press("Review requests"); await press("Review");
  expect(JSON.stringify(ui.toJSON())).toContain("Secret value");
  expect(api.decide).not.toHaveBeenCalled();
  const approve=ui.root.findByProps({label:"Approve once"}).props.onPress;
  await act(async()=>{approve();approve();}); await settle();
  expect(api.decide.mock.calls).toEqual([[{id,decision:"approve"}]]);
});
