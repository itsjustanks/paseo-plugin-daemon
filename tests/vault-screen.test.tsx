import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { EnvCatalogueScreen } from "../client/vault-screen";

vi.mock("../client/destination-frame", () => ({
  DestinationFrame: ({ navigation, children }: any) => <>{navigation(true)}{children}</>,
}));
vi.mock("../client/destination-navigation", () => ({
  DestinationNavigation: (props: any) => React.createElement("Destinations", props),
}));
vi.mock("../client/catalogue-page", () => ({
  CataloguePage: (props: any) => React.createElement("Catalogue", props),
}));

let screen: ReactTestRenderer | undefined;
const request = { name: "SYNTHETIC_KEY", kind: "secret", purpose: "Fixture" };
const props = (id: string, params?: Record<string, string>) => ({
  host: { id, label: id },
  theme: {} as React.ComponentProps<typeof EnvCatalogueScreen>["theme"],
  layout: { compact: false, platform: "web" as const },
  params,
});
const selected = () => screen!.root.findByType("Destinations" as any).props;
const page = () => screen!.root.findByType("Catalogue" as any);
const update = (id: string, params?: Record<string, string>) =>
  act(async () => screen!.update(<EnvCatalogueScreen {...props(id, params)} />));
afterEach(async () => { await act(async () => screen?.unmount()); screen = undefined; });

it("defaults to Credentials and opens each slash request there, even with identical fields", async () => {
  await act(async () => { screen = create(<EnvCatalogueScreen {...props("first")} />); });
  expect(selected().active).toBe("credentials");
  await act(async () => selected().onSelect("agent-access"));
  expect(page().props.destination).toBe("agent-access");
  await update("first", { ...request, requestId: "1" });
  expect(selected().active).toBe("credentials");
  expect(page().props.request).toEqual(request);
  const firstForm = page();
  await update("first", { ...request, requestId: "2" });
  expect(page()).not.toBe(firstForm);
});

it("remounts content on host switches and clears the request while retaining the destination", async () => {
  const params = { ...request, requestId: "1" };
  await act(async () => { screen = create(<EnvCatalogueScreen {...props("first", params)} />); });
  await update("second", params);
  expect(page().props.request).toBeUndefined();
  await update("first", params);
  expect(page().props.request).toBeUndefined();

  await act(async () => selected().onSelect("agent-access"));
  const firstApprovals = page();
  await update("second", params);
  expect(page().props).toMatchObject({ destination: "agent-access", hostId: "second" });
  expect(page()).not.toBe(firstApprovals);
});
