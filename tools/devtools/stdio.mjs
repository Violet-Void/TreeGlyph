import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { findChromium } from '../../scripts/dev-browser.mjs';

// Use the pinned package's declared stdio entry in-process: EOF and signals
// reach the upstream server directly. Never install a package on agent startup.
const tool = new URL(
  './node_modules/chrome-devtools-mcp/package.json',
  import.meta.url
);
try {
  const { bin } = JSON.parse(await readFile(tool, 'utf8'));
  const { chromium } = await import('@playwright/test');
  const entry = new URL(bin['chrome-devtools-mcp'], tool);
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const browser = await findChromium(chromium);

  // Don't inherit a cd4a config that might select another browser/profile or endpoint.
  process.env.CHROME_DEVTOOLS_MCP_NO_CONFIG_DISCOVERY = '1';
  process.env.CHROME_DEVTOOLS_MCP_NO_UPDATE_CHECKS = '1';
  process.argv = [
    process.execPath,
    fileURLToPath(entry),
    '--isolated',
    '--headless',
    '--categoryExtensions=true',
    '--no-usage-statistics',
    '--no-performance-crux',
    `--workspace=${root}`,
    `--executablePath=${browser}`,
  ];
  await import(entry.href);
} catch (error) {
  if (error?.code === 'ENOENT' || error?.code === 'ERR_MODULE_NOT_FOUND') {
    console.error(
      'TreeGlyph DevTools: run npm run setup and npm ci --prefix tools/devtools --ignore-scripts in this worktree first.'
    );
  } else {
    console.error(
      'TreeGlyph DevTools:',
      error instanceof Error ? error.message : String(error)
    );
  }
  process.exitCode = 1;
}
