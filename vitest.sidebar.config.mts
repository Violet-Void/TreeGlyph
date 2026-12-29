import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('./sidebar', import.meta.url));
const src = path.join(root, 'src');
// Match the sidebar's existing absolute source imports, but resolve React and
// its DOM test library from its own npm lock, not the options UI's React 19.
const alias = fs
  .readdirSync(src, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() || /(?<!\.d)\.tsx?$/.test(entry.name))
  .map((entry) => ({
    find: entry.name.replace(/\.tsx?$/, ''),
    replacement: path.join(src, entry.name),
  }));
export default defineConfig({
  root,
  resolve: { alias },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    globals: true,
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'https://github.com/acme/demo' } },
  },
});
