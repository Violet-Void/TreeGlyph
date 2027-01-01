import fs from 'node:fs/promises';
import { availableIconPacks, generateManifest } from 'material-icon-theme';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
export async function prepareIconList(out) {
  const lookup = {};
  for (const dir of [
    path.join(root, 'node_modules/material-icon-theme/icons'),
    path.join(root, 'src/custom'),
  ]) {
    for (const name of (await fs.readdir(dir)).sort()) {
      if (!name.endsWith('.svg')) continue;
      if (out) await fs.copyFile(path.join(dir, name), path.join(out, name));
      lookup[name.replace('.clone', '').replace(/\.svg$/, '')] = name;
    }
  }
  await writeIndex('icon-list', lookup);
  await writeIndex('pack-previews', packPreviews(lookup));
}

async function writeIndex(name, index) {
  const file = path.join(root, 'src', name + '.json');
  const data = JSON.stringify(index);
  try {
    if ((await fs.readFile(file, 'utf8')) === data) return;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  await fs.writeFile(file, data);
}

// Only the four stock examples per pack are needed in settings. Resolving
// full icon manifests inside a toolbar or select menu blocks the UI thread.
const special = new Map([
  ['', 'README.md'],
  ['angular', 'app.component.ts'],
  ['angular_ngrx', 'effects/'],
  ['nest', 'main.controller.ts'],
  ['react', 'routes/'],
  ['react_redux', 'reducers/'],
  ['roblox', 'default.project.json'],
  ['qwik', 'index.tsx'],
  ['vue', 'directives/'],
  ['vue_vuex', 'modules/'],
  ['bashly', 'settings.yml'],
]);
function packPreviews(assets) {
  return Object.fromEntries(
    ['', ...availableIconPacks].map((pack) => {
      // A stored empty string means the theme's own default in the renderer.
      const manifest = generateManifest({ activeIconPack: pack || undefined });
      const example = special.get(pack);
      if (!example)
        throw Error(`Missing preview example for icon pack "${pack}"`);
      const samples = ['components/', 'store/', 'app.tsx', example];
      return [
        pack,
        samples.map((sample) => {
          const isFolder = sample.endsWith('/');
          const name = isFolder ? sample.slice(0, -1) : sample;
          const key = name.toLowerCase();
          const candidates = isFolder
            ? [['folderNames', key]]
            : [
                ['fileNames', key],
                ...key
                  .split('.')
                  .slice(1)
                  .flatMap((_, i, parts) => {
                    const ext = parts.slice(i).join('.');
                    return [
                      ['fileExtensions', ext],
                      ['languageIds', ext],
                    ];
                  }),
              ];
          const match = candidates.find(([map, key]) =>
            Object.hasOwn(manifest[map] ?? {}, key)
          );
          const fallback = isFolder ? 'folder' : 'file';
          const stock = match ? manifest[match[0]][match[1]] : fallback;
          const variant = match
            ? (manifest.light?.[match[0]]?.[match[1]] ?? stock)
            : stock;
          const dark = assets[stock] ?? assets[fallback];
          const light =
            assets[variant + '_light'] ??
            assets[variant] ??
            assets[stock + '_light'] ??
            dark;
          return { name, dark, light };
        }),
      ];
    })
  );
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  await prepareIconList();
