// The same edition of each palette is used by both independently bundled UIs.
// Canvas sits under rows/cards; surface is the surrounding page/panel.
export const lightPalettes = {
  'light-snow': {
    surface: '#f1f7fd',
    canvas: '#fbfdff',
    ink: '#1e334a',
    muted: '#455d74',
    edge: '#70859a',
    accent: '#205a87',
    tint: '#d8eaf9',
  },
  'light-paper': {
    surface: '#f6eddc',
    canvas: '#fffaf0',
    ink: '#3d3228',
    muted: '#675544',
    edge: '#927a61',
    accent: '#834b24',
    tint: '#ecdec6',
  },
} as const;

export type LightPalette = (typeof lightPalettes)[keyof typeof lightPalettes];
export function isLightPalette(id: string): id is keyof typeof lightPalettes {
  return id === 'light-snow' || id === 'light-paper';
}
