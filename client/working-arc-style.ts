/** Keep the original six-pixel marker footprint inside the status badge. */
export function workingArcStyle(color: string) {
  return {
    width: 10, height: 10, marginHorizontal: -2, borderRadius: 5,
    borderWidth: 1.5, borderColor: color, borderLeftColor: "transparent",
    flexShrink: 0,
  };
}
