// Playwright serializes this function into the browser. Rasterize the computed
// color, including alpha, rather than parsing one particular CSS color syntax.
export function readSurfacePixel(element: Element): number[] {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D context for the surface paint assertion');
  ctx.fillStyle = getComputedStyle(element).backgroundColor;
  ctx.fillRect(0, 0, 1, 1);
  return Array.from(ctx.getImageData(0, 0, 1, 1).data);
}
export function opaqueTone([r, g, b, alpha]: number[]):
  | 'light'
  | 'dark'
  | null {
  return alpha === 255 ? (Math.max(r, g, b) < 128 ? 'dark' : 'light') : null;
}
