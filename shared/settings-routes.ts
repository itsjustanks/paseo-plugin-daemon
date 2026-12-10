export const SETTINGS_ROUTES = {
  "skill-matching": "Skill matching",
  "agent-controls": "Agent controls and skill classifier",
  "composer-predictions": "Composer predictions",
  "chat-sidebar": "Chats sidebar",
  "host-workspace": "Host and workspace",
  "host-processes": "Processes and monitoring",
  "disk-preferences": "Storage and retention",
  "worker-preferences": "Machines and sandboxes",
  "skills-preferences": "Skills and memories",
  "connector-injection": "Project connectors",
  "connector-health": "Connector health checks",
  "bot-approvals": "Assistant approvals",
} as const;

export type SettingsRoute = keyof typeof SETTINGS_ROUTES;
export const settingsRoutes = Object.keys(SETTINGS_ROUTES) as SettingsRoute[];
export function isSettingsRoute(route: string | null): route is SettingsRoute {
  return route !== null && Object.prototype.hasOwnProperty.call(SETTINGS_ROUTES, route);
}
