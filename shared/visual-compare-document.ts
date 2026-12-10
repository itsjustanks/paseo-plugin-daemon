/** Self-contained HtmlFrame document. Callers own same-chat attachment authorization. */
export function comparisonDocument(input: { before: string; after: string; title: string; dark: boolean }): string {
  validateImage(input.before);
  validateImage(input.after);
  const title = escapeHtml(input.title.slice(0, 512));
  return `<!doctype html>
<html lang="en" style="color-scheme:${input.dark ? "dark" : "light"}"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>${title}</title><style>
:root{font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;--bg:${input.dark ? "#1c1c1c" : "#ffffff"};--fg:${input.dark ? "#eeeeee" : "#202124"};--raised:${input.dark ? "#242424" : "#f6f6f6"};--border:${input.dark ? "#404040" : "#d6d6d6"};--muted:${input.dark ? "#b0b0b0" : "#575c63"};--accent:${input.dark ? "#75b8ff" : "#185da5"};background:var(--bg);color:var(--fg)}
*{box-sizing:border-box}body{margin:0;padding:16px}h1{font-size:16px;font-weight:600;margin:0 0 12px;overflow-wrap:anywhere}nav{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}button{font:inherit;color:var(--muted);background:var(--raised);border:1px solid var(--border);border-radius:8px;padding:10px 12px;min-height:44px;cursor:pointer}button[aria-pressed=true]{color:var(--fg);border-color:var(--accent);box-shadow:inset 0 -2px var(--accent)}:focus-visible{outline:2px solid var(--accent);outline-offset:3px}#controls{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:0 0 12px;min-height:44px}#controls label{font-size:13px;color:var(--muted)}input[type=range]{accent-color:var(--accent);min-width:120px;flex:1;height:44px;margin:0;touch-action:pan-y}output{font-variant-numeric:tabular-nums;min-width:4ch;text-align:right}#stage{position:relative;border:1px solid var(--border);border-radius:10px;overflow:hidden;background:var(--raised);isolation:isolate}#pair{position:relative;aspect-ratio:4/3}figure{margin:0;position:absolute;inset:0}img{display:block;width:100%;height:100%;object-fit:contain}figcaption{position:absolute;top:10px;left:10px;color:var(--fg);background:var(--bg);border:1px solid var(--border);border-radius:5px;padding:3px 8px;font-size:12px;pointer-events:none}#after figcaption{left:auto;right:10px}#divider{position:absolute;left:50%;top:0;bottom:0;width:2px;background:var(--accent);pointer-events:none}#divider:after{content:'↔';position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);background:var(--bg);color:var(--fg);border:1px solid var(--accent);border-radius:50%;width:38px;height:38px;display:grid;place-items:center}#wipe-hit{position:absolute;inset:0;touch-action:pan-y;cursor:ew-resize}#pair.side{display:grid;grid-template-columns:1fr 1fr;aspect-ratio:auto;align-items:start}#pair.side figure{position:relative;inset:auto;min-width:0}#pair.side img{height:auto}#pair.side #before{border-right:1px solid var(--border)}canvas{display:block;width:100%;height:auto}#status{color:var(--muted);font-size:12px;margin:12px 0 0;overflow-wrap:anywhere}#legend{display:flex;justify-content:space-between;font-size:12px;color:var(--muted);margin-top:8px}[hidden]{display:none!important}@media(max-width:420px){body{padding:12px}nav{gap:4px}button{padding:9px 10px;font-size:13px}#controls{gap:8px}figcaption{top:6px;left:6px;padding:2px 6px}#after figcaption{right:6px}}
</style></head><body><h1>${title}</h1>
<nav aria-label="Comparison mode"><button type="button" data-mode="wipe" aria-pressed="true">Wipe</button><button type="button" data-mode="side" aria-pressed="false">Side by side</button><button type="button" data-mode="overlay" aria-pressed="false">Overlay</button><button type="button" data-mode="diff" aria-pressed="false">Difference</button></nav>
<div id="controls"><label id="range-label" for="amount">Wipe position</label><input id="amount" type="range" min="0" max="100" value="50" aria-label="Wipe position"><output id="value" for="amount">50%</output></div>
<div id="stage" aria-label="Image comparison"><div id="pair"><figure id="before"><img id="before-img" alt="Before" src="${input.before}"><figcaption>Before</figcaption></figure><figure id="after"><img id="after-img" alt="After" src="${input.after}"><figcaption>After</figcaption></figure><div id="divider"></div><div id="wipe-hit" aria-hidden="true"></div></div><canvas id="difference" aria-label="Absolute pixel difference on white" role="img" hidden></canvas></div>
<div id="legend"><span>Before</span><span>After</span></div><p id="status" role="status" aria-live="polite">Loading images…</p>
<script>${viewerScript}</script></body></html>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Check encoded size and header dimensions before a browser decoder allocates pixels. */
function validateImage(url: string): void {
  if (typeof url !== "string" || url.length > 16 * 1024 * 1024 || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(url) || (url.length - url.indexOf(",") - 1) % 4 !== 0) {
    throw new Error("Expected a PNG or JPEG base64 data URL (maximum 12 MiB).");
  }
  const start = url.indexOf(",") + 1;
  // JPEG metadata is bounded as well; headers beyond 128 KiB are refused.
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const bytes: number[] = [];
  let bits = 0, value = 0;
  for (let i = start; i < Math.min(url.length, start + 174764) && url[i] !== "="; i++) {
    value = (value << 6) | alphabet.indexOf(url[i]); bits += 6;
    if (bits >= 8) { bits -= 8; bytes.push((value >>> bits) & 255); }
  }
  const u16 = (i: number) => bytes[i] * 256 + bytes[i + 1];
  const u32 = (i: number) => u16(i) * 65536 + u16(i + 2);
  let width = 0, height = 0;
  if (url.startsWith("data:image/png;") && bytes.slice(0, 8).join() === "137,80,78,71,13,10,26,10" && u32(8) === 13 && bytes.slice(12, 16).join() === "73,72,68,82") {
    width = u32(16); height = u32(20);
  } else if (url.startsWith("data:image/jpeg;") && u16(0) === 0xffd8) {
    let i = 2;
    while (i + 3 < bytes.length) {
      if (bytes[i++] !== 255) break;
      while (bytes[i] === 255) i++;
      const marker = bytes[i++];
      if (marker === 0xda || marker === 0xd9) break;
      const length = u16(i);
      if (length < 2 || i + length > bytes.length) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && length >= 8) {
        height = u16(i + 3); width = u16(i + 5); break;
      }
      i += length;
    }
  }
  if (!width || !height || width > 8192 || height > 8192 || width * height > 8_000_000) {
    throw new Error("Image header invalid or image exceeds 8192 px per edge / 8 megapixels.");
  }
}

// Static program: untrusted strings are never interpolated into JavaScript.
const viewerScript = String.raw`
(function () {
'use strict';
const $ = (id) => document.getElementById(id);
const before = $('before-img'), after = $('after-img'), pair = $('pair');
const slider = $('amount'), canvas = $('difference'), status = $('status');
let mode = 'wipe', ready = false, failed = false, diffReady = false;
const positions = { wipe: 50, overlay: 50 };
function render() {
  const adjustable = mode === 'wipe' || mode === 'overlay';
  $('controls').hidden = !adjustable;
  $('legend').hidden = mode === 'diff';
  pair.hidden = mode === 'diff'; canvas.hidden = mode !== 'diff' || !diffReady;
  pair.className = mode === 'side' ? 'side' : '';
  if (ready) pair.style.aspectRatio = mode === 'side' ? 'auto' : before.naturalWidth + ' / ' + before.naturalHeight;
  $('divider').hidden = mode !== 'wipe'; $('wipe-hit').hidden = mode !== 'wipe';
  const amount = positions[mode] === undefined ? 50 : positions[mode];
  slider.value = String(amount); $('value').textContent = amount + '%';
  const label = mode === 'overlay' ? 'After opacity' : 'Wipe position';
  $('range-label').textContent = label; slider.setAttribute('aria-label', label);
  $('after').style.clipPath = mode === 'wipe' ? 'inset(0 0 0 ' + amount + '%)' : 'none';
  $('after').style.opacity = mode === 'overlay' ? String(amount / 100) : '1';
  $('divider').style.left = amount + '%';
  document.querySelectorAll('[data-mode]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
  if (failed) { status.textContent = 'Images could not be decoded. Use PNG or JPEG within the size limits.'; return; }
  if (!ready) return;
  status.textContent = before.naturalWidth + ' × ' + before.naturalHeight + ' before · ' + after.naturalWidth + ' × ' + after.naturalHeight + ' after';
  if (mode === 'wipe') status.textContent += ' · Drag the image or use the slider arrow keys.';
  if (mode === 'overlay') status.textContent += ' · Adjust After opacity to compare.';
  if (mode === 'diff') drawDifference();
}
function drawDifference() {
  if (before.naturalWidth !== after.naturalWidth || before.naturalHeight !== after.naturalHeight) {
    status.textContent = 'Difference requires equal image dimensions. Use Wipe, Overlay or Side by side.'; return;
  }
  if (diffReady) { canvas.hidden = false; status.textContent = 'Absolute RGB difference, composited on white. Black means identical.'; return; }
  let scratch;
  try {
    canvas.width = before.naturalWidth; canvas.height = before.naturalHeight;
    scratch = document.createElement('canvas'); scratch.width = canvas.width; scratch.height = canvas.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const other = scratch.getContext('2d', { willReadFrequently: true });
    if (!ctx || !other) throw new Error('Canvas unavailable');
    // Flatten transparency consistently, including hidden RGB in fully transparent pixels.
    ctx.fillStyle = other.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height); other.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(before, 0, 0); other.drawImage(after, 0, 0);
    const a = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const b = other.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < a.data.length; i += 4) {
      for (let c = 0; c < 3; c++) a.data[i + c] = Math.abs(a.data[i + c] - b.data[i + c]);
      a.data[i + 3] = 255;
    }
    ctx.putImageData(a, 0, 0); diffReady = true; canvas.hidden = false;
    status.textContent = 'Absolute RGB difference, composited on white. Black means identical.';
  } catch (_) {
    canvas.width = canvas.height = 0;
    status.textContent = 'Difference could not be calculated within canvas limits. Use another mode.';
  } finally { if (scratch) scratch.width = scratch.height = 0; }
}
slider.addEventListener('input', () => { positions[mode] = Math.max(0, Math.min(100, Number(slider.value))); render(); });
document.querySelectorAll('[data-mode]').forEach((button) => button.addEventListener('click', () => { mode = button.dataset.mode; render(); }));
const hit = $('wipe-hit'); let dragging = false;
function move(event) {
  const rect = pair.getBoundingClientRect();
  if (rect.width) { positions.wipe = Math.round(Math.max(0, Math.min(100, (event.clientX - rect.left) / rect.width * 100))); render(); }
}
hit.addEventListener('pointerdown', (event) => {
  if (event.isPrimary === false || (event.button !== undefined && event.button !== 0)) return;
  dragging = true; hit.setPointerCapture(event.pointerId); move(event);
});
hit.addEventListener('pointermove', (event) => { if (dragging) move(event); });
hit.addEventListener('pointerup', () => { dragging = false; });
hit.addEventListener('pointercancel', () => { dragging = false; });
hit.addEventListener('lostpointercapture', () => { dragging = false; });
function load(image) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { image.onload = image.onerror = null; image.removeAttribute('src'); reject(new Error('Decode timeout')); }, 10000);
    const done = () => {
      clearTimeout(timer); image.onload = image.onerror = null;
      const w = image.naturalWidth, h = image.naturalHeight;
      if (!w || !h || w > 8192 || h > 8192 || w * h > 8000000) reject(new Error('Decode size limit')); else resolve();
    };
    image.onload = done; image.onerror = () => { clearTimeout(timer); reject(new Error('Decode failed')); };
    if (image.complete) done();
  });
}
Promise.all([load(before), load(after)]).then(() => {
  ready = true;
  // Use the shared containing frame for unlike dimensions; never stretch either image.
  pair.style.aspectRatio = before.naturalWidth + ' / ' + before.naturalHeight;
  render();
}, () => { failed = true; render(); });
render();
})();`;
