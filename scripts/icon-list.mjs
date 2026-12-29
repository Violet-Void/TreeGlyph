import fs from 'node:fs/promises';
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
  const file = path.join(root, 'src/icon-list.json');
  const data = JSON.stringify(lookup);
  try {
    if ((await fs.readFile(file, 'utf8')) === data) return;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  await fs.writeFile(file, data);
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
)
  await prepareIconList();
