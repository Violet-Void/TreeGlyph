import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';

test('Chromium decodes and paints all four Octicons from the built sidebar stylesheet', async ({
  page,
}) => {
  const css = await fs.readFile(
    path.resolve('dist/chrome-edge/sidebar/content.css'),
    'utf8'
  );
  const data = [
    ...css.matchAll(/url\(\s*(["']?)(data:image\/svg\+xml[^)]+?)\1\s*\)/g),
  ].map((m) => m[2]);
  const glyphs = await page.evaluate(async (urls) => {
    const result: Record<
      string,
      {
        namespace: string | null;
        pixels: number;
        width: number;
        height: number;
      }
    > = {};
    for (const url of urls) {
      const svg = new DOMParser().parseFromString(
        await (await fetch(url)).text(),
        'image/svg+xml'
      ).documentElement;
      const name = /\bocticon-(chevron-down|copy|check|x)\b/.exec(
        svg.getAttribute('class') || ''
      )?.[1];
      if (!name || name in result) continue;
      const img = new Image();
      img.src = url;
      let pixels = 0;
      try {
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 16;
        canvas.height = 16;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0, 16, 16);
        const rgba = ctx.getImageData(0, 0, 16, 16).data;
        for (let i = 3; i < rgba.length; i += 4) if (rgba[i]) pixels++;
      } catch {
        /* A broken CSS image fails the pixel assertions below. */
      }
      result[name] = {
        namespace: svg.namespaceURI,
        pixels,
        width: img.naturalWidth,
        height: img.naturalHeight,
      };
    }
    return result;
  }, data);
  expect(Object.keys(glyphs).sort()).toEqual([
    'check',
    'chevron-down',
    'copy',
    'x',
  ]);
  for (const [name, glyph] of Object.entries(glyphs)) {
    expect.soft(glyph.namespace, name).toBe('http://www.w3.org/2000/svg');
    expect.soft([glyph.width, glyph.height], name).toEqual([16, 16]);
    expect.soft(glyph.pixels, name).toBeGreaterThan(0);
    expect.soft(glyph.pixels, name).toBeLessThan(256);
  }
});
