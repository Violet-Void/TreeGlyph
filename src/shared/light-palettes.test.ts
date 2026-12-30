import { expect, it } from 'vitest';
import { lightPalettes } from './light-palettes';

function luminance(hex: string) {
  const rgb = [1, 3, 5].map((i) => {
    const s = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
for (const [name, p] of Object.entries(lightPalettes)) {
  it(name + ' keeps text, keyboard focus and control borders legible', () => {
    for (const bg of [p.surface, p.canvas, p.tint]) {
      for (const text of [p.ink, p.muted, p.accent]) {
        expect(contrast(text, bg)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(p.edge, bg)).toBeGreaterThanOrEqual(3);
    }
    expect(contrast('#ffffff', p.accent)).toBeGreaterThanOrEqual(4.5);
  });
}
