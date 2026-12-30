import { fileURLToPath } from 'node:url';

// Native host tool filters. The stdio server itself stays identical for every client.
export const serverName = 'treeglyph_devtools';
export const tools = Object.freeze([
  'install_extension',
  'list_extensions',
  'reload_extension',
  'list_pages',
  'new_page',
  'navigate_page',
  'take_snapshot',
  'take_screenshot',
  'click',
  'get_css_styles',
  'list_console_messages',
]);
export const launcher = fileURLToPath(new URL('./stdio.mjs', import.meta.url));
const bundle = fileURLToPath(
  new URL('../../dist/chrome-edge', import.meta.url)
);

export function configFor(harness, node = process.execPath) {
  const server = { command: node, args: [launcher] };
  if (harness === 'claude')
    return {
      'treeglyph-inspector': {
        description:
          'Inspect the built TreeGlyph extension in a disposable Chromium.',
        prompt: `Use only the isolated TreeGlyph inspector. Install the local bundle at ${JSON.stringify(bundle)}, then inspect the requested fixture or public page. Do not sign in or use a personal browser.`,
        tools: tools.map((tool) => `mcp__${serverName}__${tool}`),
        mcpServers: [{ [serverName]: { type: 'stdio', ...server } }],
      },
    };
  if (harness === 'pi')
    return {
      ...server,
      exposure: 'hidden',
      toolExposure: Object.fromEntries(tools.map((tool) => [tool, 'deferred'])),
    };
  if (harness === 'antigravity')
    return {
      mcpServers: { [serverName]: { ...server, enabledTools: [...tools] } },
    };
  throw new Error(
    'Choose claude, pi or antigravity. OpenCode uses the project opencode.json.'
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3)
    throw new Error(
      'Usage: node tools/devtools/harness-config.mjs <claude|pi|antigravity>'
    );
  console.log(JSON.stringify(configFor(process.argv[2])));
}
