export type PluginArea = "Overview" | "Plugin" | "Connector" | "Skill";
export function pluginArea(params: Record<string,string>): PluginArea {
  const aliases: Record<string,PluginArea> = {overview:"Overview",home:"Overview",all:"Overview",library:"Overview",plugin:"Plugin",plugins:"Plugin",connector:"Connector",connectors:"Connector",mcp:"Connector",skill:"Skill",skills:"Skill"};
  if(params.area && aliases[params.area.toLowerCase()]) return aliases[params.area.toLowerCase()];
  if(params.plugin) return "Plugin";
  if(params.skill) return "Skill";
  if(params.connector || params.projectConnector) return "Connector";
  return "Overview";
}
export function pluginRoute(current:Record<string,string>,area:PluginArea,params:Record<string,string>={}) {
  const host = Object.fromEntries(Object.entries(current).filter(([key])=>["host","hostId","serverId"].includes(key)));
  return {...host,area,...params};
}
export function inventorySummary(pending:boolean,error:boolean,count:number|undefined,noun:string,incomplete=false) {
  if(error) return "Inventory unavailable";
  if(pending || count === undefined) return "Checking inventory…";
  if(incomplete) return count ? `${count} reported · incomplete` : "Inventory incomplete";
  return `${count} ${noun}${count===1?"":"s"}`;
}
