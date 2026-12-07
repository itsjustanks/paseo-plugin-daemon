import type { PluginRpcContract } from "@getpaseo/plugin";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import type { ZodType, input as ZodInput, output as ZodOutput } from "zod";
import {
  handleMcpAdd,
  handleMcpApply,
  handleMcpAuth,
  handleMcpDefAll,
  handleMcpEditOne,
  buildDestinations,
  destNamesAll,
  handleMcpMatrix,
  handleMcpRemove,
  handleMcpRename,
  handleMcpSync,
} from "./handlers";
import { handleMcpCatalog, handleMcpCatalogEntry, handleMcpCatalogInstall, handleMcpCatalogPlan, handleMcpCatalogTeamAuth, hostCatalogSettings } from "./catalog";
import { handleMcpCopyAll, handleMcpCopyPlan } from "./copy-all";
import { handleMcpAgentChat, handleMcpTurnOffUnused, registerChatNotices } from "./chat";
import { handleMcpAgentServers, handleMcpSetEnabled } from "./enabled";
import { handleMcpHealth, handleMcpHealthCached } from "./health";
import { registerHooks } from "./hooks";
import { runShutdown, runStart } from "./lifecycle";
import {
  handleMcpExport,
  handleMcpExportFile,
  handleMcpImportApply,
  handleMcpImportParse,
  handleMcpLogin,
  handleMcpLoginCancel,
  handleMcpLoginComplete,
  handleMcpLoginStatus,
  handleMcpLogout,
  handleMcpRawGet,
  handleMcpRawPut,
} from "./mcpjson";
import { handleMcpPaseoTools, handleMcpSetPaseoTools } from "./paseo-tools";
import { markClientSeen } from "./presence";
import { handleMcpSiblings } from "./siblings";
import { handleMcpTools, handleMcpToolsCached } from "./tools";
import { handleMcpWorkspace } from "./workspace";
import {
  mcpAdd,
  mcpAgentChat,
  mcpTurnOffUnused,
  mcpAgentServers,
  mcpApply,
  mcpAuth,
  mcpDefAll,
  mcpEditOne,
  mcpHealth,
  mcpHealthCached,
  hostConnectorNames,
  mcpMatrix,
  mcpPaseoTools,
  mcpRemove,
  mcpRename,
  mcpSetEnabled,
  mcpSetPaseoTools,
  mcpSiblings,
  mcpSync,
  mcpTools,
  mcpToolsCached,
  mcpWorkspace,
} from "../../shared/connectors/contracts";
import {
  mcpExport,
  mcpExportFile,
  mcpImportApply,
  mcpImportParse,
  mcpLogin,
  mcpLoginCancel,
  mcpLoginComplete,
  mcpLoginStatus,
  mcpLogout,
  mcpRawGet,
  mcpRawPut,
} from "../../shared/connectors/mcpjson";
import { mcpCopyAll, mcpCopyPlan } from "../../shared/connectors/copy-all";
import { mcpCatalog, mcpCatalogEntry, mcpCatalogInstall, mcpCatalogPlan, mcpCatalogTeamAuth } from "../../shared/connectors/catalog";
import { healthSettings, injectionSettings, promoSettings } from "../../shared/connectors/settings";

/** Slow enough to be worth a line in the daemon log. */
const SLOW_RPC_MS = 5_000;

export default function contribute(server: PluginServerContext) {
  // Every RPC comes from a connected app: note it (background passes rest
  // while nobody is looking, server/presence.ts), and log the slow ones so a
  // stall shows up in `paseo plugin logs` with its name.
  const handle = <I extends ZodType, O extends ZodType>(
    contract: PluginRpcContract<I, O>,
    handler: (input: ZodOutput<I>, context: PluginHandlerContext) => ZodInput<O> | Promise<ZodInput<O>>,
  ) =>
    server.handle(contract, async (input, context) => {
      markClientSeen();
      const began = Date.now();
      try {
        return await handler(input, context);
      } finally {
        const ms = Date.now() - began;
        if (ms >= SLOW_RPC_MS) console.warn(`[paseo-mcp] ${contract.name} took ${(ms / 1000).toFixed(1)} s`);
      }
    });

  server.registerSettings(injectionSettings);
  server.registerSettings(healthSettings);
  server.registerSettings(promoSettings);
  server.registerSettings(hostCatalogSettings);
  const stopInjection = registerHooks(server);
  const stopNotices = registerChatNotices(server);
  handle(hostConnectorNames, async (_input, { paseo }) => {
    const destinations = await buildDestinations(paseo);
    return { names: [...new Set(destinations.flatMap(dest => [...destNamesAll(dest)]))].sort() };
  });
  handle(mcpMatrix, handleMcpMatrix);
  handle(mcpAdd, handleMcpAdd);
  handle(mcpApply, handleMcpApply);
  handle(mcpAuth, handleMcpAuth);
  handle(mcpDefAll, handleMcpDefAll);
  handle(mcpEditOne, handleMcpEditOne);
  handle(mcpRename, handleMcpRename);
  handle(mcpHealth, handleMcpHealth);
  handle(mcpHealthCached, handleMcpHealthCached);
  handle(mcpRemove, handleMcpRemove);
  handle(mcpSync, handleMcpSync);
  handle(mcpTools, handleMcpTools);
  handle(mcpToolsCached, handleMcpToolsCached);
  handle(mcpWorkspace, handleMcpWorkspace);
  handle(mcpAgentServers, handleMcpAgentServers);
  handle(mcpSetEnabled, handleMcpSetEnabled);
  handle(mcpAgentChat, handleMcpAgentChat);
  handle(mcpTurnOffUnused, handleMcpTurnOffUnused);
  handle(mcpRawGet, handleMcpRawGet);
  handle(mcpRawPut, handleMcpRawPut);
  handle(mcpImportParse, handleMcpImportParse);
  handle(mcpImportApply, handleMcpImportApply);
  handle(mcpExport, handleMcpExport);
  handle(mcpExportFile, handleMcpExportFile);
  handle(mcpLogin, handleMcpLogin);
  handle(mcpLoginComplete, handleMcpLoginComplete);
  handle(mcpLoginStatus, handleMcpLoginStatus);
  handle(mcpLoginCancel, handleMcpLoginCancel);
  handle(mcpLogout, handleMcpLogout);
  handle(mcpSiblings, handleMcpSiblings);
  handle(mcpPaseoTools, handleMcpPaseoTools);
  handle(mcpSetPaseoTools, handleMcpSetPaseoTools);
  handle(mcpCatalog, handleMcpCatalog);
  handle(mcpCatalogPlan, handleMcpCatalogPlan);
  handle(mcpCatalogInstall, handleMcpCatalogInstall);
  handle(mcpCatalogEntry, handleMcpCatalogEntry);
  handle(mcpCatalogTeamAuth, handleMcpCatalogTeamAuth);
  handle(mcpCopyPlan, handleMcpCopyPlan);
  handle(mcpCopyAll, handleMcpCopyAll);

  runStart();
  return () => { stopInjection(); stopNotices(); runShutdown(); };
}
