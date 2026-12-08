// Saved portrait colors are opaque six-digit hex. Theme colors may also be
// symbolic on a host; keep its contrasting foreground token in that case.
function rgb(hex: string) {
  const match = /^#([\da-f]{6})$/i.exec(hex);
  return match ? [0, 2, 4].map(index => parseInt(match[1].slice(index, index+2), 16)) : null;
}
export function luminance(color: number[]) {
  const [r, g, b] = color.map(channel => {
    const value = channel/255;
    return value <= .04045 ? value/12.92 : ((value+.055)/1.055)**2.4;
  });
  return .2126*r + .7152*g + .0722*b;
}
const contrast = (a: number, b: number) => (Math.max(a,b)+.05)/(Math.min(a,b)+.05);

export function avatarBackingColor(face: string, surface: string, foreground: string) {
  const color = rgb(face), backdrop = rgb(surface);
  if (!color || !backdrop) return foreground;
  const faceLight = luminance(color), surfaceLight = luminance(backdrop);
  let best = foreground, bestScore = -1;
  // Prefer a nearby shade, but preserve a visible silhouette (2:1) and a
  // clear avatar boundary on its actual shelf (3:1). All candidates are opaque.
  for (let amount = .05; amount <= 1.001; amount += .05) {
    for (const target of [0, 255]) {
      const shade = color.map(channel => Math.round(channel*(1-amount)+target*amount));
      const light = luminance(shade);
      const score = Math.min(contrast(light,faceLight)/2, contrast(light,surfaceLight)/3);
      if (score > bestScore) { bestScore = score; best = '#'+shade.map(channel=>channel.toString(16).padStart(2,'0')).join(''); }
      if (score >= 1) return '#'+shade.map(channel=>channel.toString(16).padStart(2,'0')).join('');
    }
  }
  return best;
}
