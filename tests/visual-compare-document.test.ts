import { describe, expect, it } from 'vitest';
import { runInNewContext } from 'node:vm';
import { comparisonDocument } from '../shared/visual-compare-document';

const png = (w = 2, h = 1) => {
  const header = Buffer.alloc(33);
  Buffer.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]).copy(header);
  header.writeUInt32BE(w, 16); header.writeUInt32BE(h, 20);
  return 'data:image/png;base64,' + header.toString('base64');
};
const doc = (extra = {}) => comparisonDocument({ before: png(), after: png(), title: 'Comparison', dark: false, ...extra });

function runtime(options: { unequal?: boolean; badDecode?: boolean; noCanvas?: boolean } = {}) {
  const elements: Record<string, any> = {};
  const result = new Uint8ClampedArray([20,30,40,255,100,90,80,255]);
  const context = (data = result) => ({ fillRect() {}, drawImage() {}, getImageData: () => ({ data }), putImageData: (value: any) => { elements.pixels = value.data; } });
  function element(id: string): any {
    return elements[id] ||= { hidden: false, value: '50', style: {}, dataset: {}, naturalWidth: 2, naturalHeight: 1, complete: true,
      handlers: {}, attrs: {}, textContent: '', setAttribute(k: string, v: string) { this.attrs[k] = v; }, removeAttribute() {},
      addEventListener(k: string, fn: any) { this.handlers[k] = fn; }, setPointerCapture() {},
      getBoundingClientRect: () => ({left: 0, width: 200}), getContext: () => options.noCanvas ? null : context() };
  }
  const buttons = ['wipe','side','overlay','diff'].map((mode) => { const e = element(mode); e.dataset.mode = mode; return e; });
  if (options.unequal) element('after-img').naturalWidth = 3;
  if (options.badDecode) element('before-img').naturalWidth = 9000;
  runInNewContext(doc().match(/<script>([\s\S]*)<\/script>/)![1], {
    document: { getElementById: element, querySelectorAll: () => buttons, createElement: () => ({ getContext: () => context(new Uint8ClampedArray([5,50,40,255,90,100,70,255])) }) },
    setTimeout, clearTimeout,
  });
  return { elements, click: (mode: string) => element(mode).handlers.click(), input: (n: number) => { element('amount').value = String(n); element('amount').handlers.input(); } };
}

describe('comparisonDocument input boundary', () => {
  it('escapes title in text and title contexts with no executable interpolation', () => {
    const html = doc({title: '</title><script>alert("x")</script><img onerror=evil>&'});
    expect(html).toContain('&lt;/title&gt;&lt;script&gt;');
    expect(html.match(/<script>/g)).toHaveLength(1);
    expect(html).not.toContain('<img onerror');
  });
  it.each(['https://example.com/a.png', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,abcd" onload="evil', 'data:image/png;base64,AAAA', 'data:image/png;base64,AA=A', 'data:image/jpeg;base64,' + Buffer.from('not jpeg').toString('base64')])('rejects invalid image %s', (before) => expect(() => doc({before})).toThrow());
  it.each([[0, 1], [8193, 1], [4000, 3000]])('rejects dimensions %s × %s before decode', (w, h) => expect(() => doc({after: png(w, h)})).toThrow());
  it('rejects oversized encoded data', () => expect(() => doc({before: 'data:image/png;base64,' + 'A'.repeat(16 * 1024 * 1024)})).toThrow());
  it('accepts JPEG SOF dimensions', () => {
    const jpeg = 'data:image/jpeg;base64,' + Buffer.from([255,216,255,192,0,11,8,0,2,0,3,1,1,17,0,255,217]).toString('base64');
    expect(doc({after: jpeg})).toContain(jpeg);
  });
  it('uses native colours and a restrictive offline CSP', () => {
    expect(doc({dark:true})).toContain('--bg:#1c1c1c'); expect(doc()).toContain('--bg:#ffffff');
    expect(doc()).toContain("connect-src 'none'"); expect(doc()).toContain("img-src data:");
  });
});

describe('viewer program', () => {
  it('defaults to accessible Wipe and clamps drag position', async () => {
    const r = runtime(); await Promise.resolve(); await Promise.resolve();
    expect(r.elements.wipe.attrs['aria-pressed']).toBe('true');
    expect(r.elements.amount.attrs['aria-label']).toBe('Wipe position');
    r.elements['wipe-hit'].handlers.pointerdown({clientX: 300, pointerId: 1, button: 0});
    expect(r.elements.after.style.clipPath).toBe('inset(0 0 0 100%)');
    r.elements['wipe-hit'].handlers.pointercancel();
    r.elements['wipe-hit'].handlers.pointermove({clientX: 0});
    expect(r.elements.amount.value).toBe('100');
  });
  it('retains separate Wipe and Overlay settings and toggles side layout', () => {
    const r = runtime(); r.input(30); r.click('overlay'); r.input(75);
    expect(r.elements.after.style.opacity).toBe('0.75'); r.click('wipe');
    expect(r.elements.amount.value).toBe('30'); r.click('side');
    expect(r.elements.pair.className).toBe('side'); expect(r.elements.controls.hidden).toBe(true);
  });
  it('computes absolute RGB pixel differences with opaque output', async () => {
    const r = runtime(); await Promise.resolve(); await Promise.resolve(); r.click('diff');
    expect([...r.elements.pixels]).toEqual([15,20,0,255,10,10,10,255]);
    expect(r.elements.difference.hidden).toBe(false);
  });
  it('refuses mismatched diff without a canvas allocation', async () => {
    const r = runtime({unequal:true}); await Promise.resolve(); await Promise.resolve(); r.click('diff');
    expect(r.elements.status.textContent).toContain('equal image dimensions');
    expect(r.elements.difference.width).toBeUndefined();
  });
  it('reports decoder dimension limits', async () => {
    const r = runtime({badDecode:true}); await Promise.resolve(); await Promise.resolve();
    expect(r.elements.status.textContent).toContain('could not be decoded');
  });
  it('handles unavailable canvas without crashing', async () => {
    const r = runtime({noCanvas:true}); await Promise.resolve(); await Promise.resolve(); r.click('diff');
    expect(r.elements.status.textContent).toContain('canvas limits'); expect(r.elements.difference.width).toBe(0);
  });
});
