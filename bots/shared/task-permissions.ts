export function isUnattendedMode(modeId?: string) {
  return modeId === "full-access" || modeId === "bypassPermissions" || modeId === "yolo";
}
