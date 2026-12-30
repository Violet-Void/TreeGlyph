// Test-only isolated build: wrap only a requested appearance write, in the
// extension's own world. Keep production JS intact and use no account/profile.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
export async function makeAppearanceFaultBundle(source: string) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'treeglyph-appearance-'));
  const cleanup = () => fs.rm(temp, { recursive: true, force: true });
  const dir = path.join(temp, 'extension');
  try {
    await fs.cp(source, dir, { recursive: true });
    const file = 'appearance-fault.js';
    await fs.writeFile(path.join(dir, file), `(() => {
      const area = browser.storage.sync, set = area.set.bind(area);
      area.set = values => {
        const state = document.documentElement.dataset;
        if (!Object.hasOwn(values, 'treeglyphAppearance') || state.testSave !== 'armed') return set(values);
        state.testSave = 'pending';
        return new Promise((_, reject) => document.addEventListener('test-release-save', () => {
          reject(Error('Deliberate offline fixture failure'));
          setTimeout(() => { state.testSave = 'rejected'; }, 0);
        }, {once: true}));
      };
    })();`);
    const mf = path.join(dir, 'manifest.json');
    const manifest = JSON.parse(await fs.readFile(mf, 'utf8'));
    const sidebar = manifest.content_scripts.find((s: { js: string[] }) => s.js.includes('sidebar/content.js'));
    sidebar.js.splice(sidebar.js.indexOf('sidebar/content.js'), 0, file);
    await fs.writeFile(mf, JSON.stringify(manifest));
    // Expose the bundled WebExtensions Promise facade before Options imports it.
    const options = path.join(dir, 'options.html');
    await fs.writeFile(options, (await fs.readFile(options, 'utf8')).replace(
      '<head>', '<head><script src="sidebar/browser-polyfill.js"></script><script src="' + file + '"></script>'
    ));
    return { dir, cleanup };
  } catch (error) {
    await cleanup();
    throw error;
  }
}
