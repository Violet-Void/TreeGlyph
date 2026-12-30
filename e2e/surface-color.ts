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

// Composite the actual CSS border over its control surface, including any
// transparent ancestors, rather than comparing unpainted palette constants.
export function readBorderContrast(element: Element): number {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d')!;
  const paint = (color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
  };
  const luminance = () => {
    const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, (v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const backgrounds = [];
  for (let el: Element | null = element; el; el = el.parentElement) {
    backgrounds.push(getComputedStyle(el).backgroundColor);
  }
  paint('#fff');
  for (const bg of backgrounds.reverse()) paint(bg);
  const surface = luminance();
  const border = getComputedStyle(element);
  if (!parseFloat(border.borderTopWidth)) return 1;
  paint(border.borderTopColor);
  const edge = luminance();
  return (Math.max(edge, surface) + 0.05) / (Math.min(edge, surface) + 0.05);
}
