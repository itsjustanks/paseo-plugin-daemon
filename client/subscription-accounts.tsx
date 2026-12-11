import React from "react";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { AccountsSurface } from "@kapybara/zerosub/client/accounts-surface";
import { contributeCommands } from "@kapybara/zerosub/client/commands";
import { contributeComposerItem } from "@kapybara/zerosub/client/composer-item";
import { contributePills } from "@kapybara/zerosub/client/pills";
import { PreferencesScreen } from "@kapybara/zerosub/client/settings-screen";
import { createZeroSubStore } from "@kapybara/zerosub/client/store";
import { SwitchRowView } from "@kapybara/zerosub/client/switch-row";
import { SWITCH_ROW_KIND, SWITCH_ROW_VERSION, SwitchRowSchema } from "@kapybara/zerosub/shared/timeline";
import { subscriptionOwner } from "../shared/subscription-accounts";

/** Host-local controls share one store and one poller, with Tools as the entry point. */
export function registerSubscriptionControls(client: PluginClientContext) {
  let disposed = false;
  const cleanups: Array<() => unknown> = [];
  function close() {
    disposed = true;
    for (const stop of cleanups.splice(0).reverse()) stop();
  }
  if (typeof client.rpc === "function") void client.rpc(subscriptionOwner, {}).then(({ mode }) => {
    if (disposed || mode !== "embedded") return;
    const store = createZeroSubStore(client);
    cleanups.push(() => store.stop());
    cleanups.push(client.addSurface("accounts", props => <AccountsSurface {...props} store={store} />));
    cleanups.push(client.addSettingsScreen({
      id: "preferences", title: "Subscription switching", icon: "SlidersHorizontal",
      Component: props => <PreferencesScreen {...props} onOpenAccounts={() => client.openSurface("accounts")} />,
    }));
    cleanups.push(client.addTimelineRenderer({ kind: SWITCH_ROW_KIND, version: SWITCH_ROW_VERSION, schema: SwitchRowSchema, Component: SwitchRowView }));
    cleanups.push(contributeCommands(client, store));
    const composer = contributeComposerItem(client, store);
    cleanups.push(composer.stop, contributePills(client, store, composer.added));
    store.start();
  }).catch(() => { close(); });
  return close;
}
