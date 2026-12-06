import { useQuery } from "@tanstack/react-query";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { formatSize } from "../../shared/disk";
import { Meta } from "../kit";
import type { DaemonPort } from "./peer-sync.client";
import { daemonRequest } from "./requests.client";

export const machineResourceKey = ["tools-machine-resources"] as const;

/** Read cached measurements only while the Machines tab displays this online computer. */
export function MachineResources({ theme, serverId, port }: Pick<PluginSurfaceProps, "theme"> & { serverId: string; port: DaemonPort }) {
  const resources = port.resources;
  const reading = useQuery({
    queryKey: [...machineResourceKey, serverId],
    queryFn: resources ? () => daemonRequest(port, "resources", resources) : undefined,
    enabled: Boolean(resources),
    refetchInterval: 60_000,
    retry: false,
  });
  if (!resources || reading.isError) return <Meta theme={theme}>Resource readings unavailable</Meta>;
  if (!reading.data) return <Meta theme={theme}>Checking resources…</Meta>;
  const { load, disk, checkedAt } = reading.data;
  const fields = [];
  if (load?.cpuPercent != null) fields.push(`CPU ${Math.round(load.cpuPercent)}%`);
  if (load && load.memoryLimitBytes > 0) {
    fields.push(`${load.memoryBasis === "container" ? "Container RAM" : "RAM"} ${formatSize(load.memoryUsedBytes)} of ${formatSize(load.memoryLimitBytes)}`);
  }
  if (disk) fields.push(`${formatSize(disk.freeBytes)} disk free`);
  return <Meta theme={theme}>{fields.length ? `${fields.join(" · ")} · Checked ${new Date(checkedAt).toLocaleTimeString()}` : "Resource readings unavailable"}</Meta>;
}
