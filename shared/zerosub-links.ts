export function zeroSubPath(host: string, destination: "accounts" | "preferences", plugin = "zerosub") {
  const id = encodeURIComponent(host);
  return destination === "accounts" ? `/h/${id}/plugin/${encodeURIComponent(plugin)}/surface/accounts` : `/settings/hosts/${id}/plugins/${encodeURIComponent(plugin)}/preferences`;
}
