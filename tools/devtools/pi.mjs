import { configFor, serverName } from './harness-config.mjs';

// Load explicitly with pi -e; nothing in .pi/extensions is auto-discovered.
export default function treeglyphInspector(pi) {
  // Pi also ships a standalone binary: its process.execPath need not be Node.
  pi.registerMcpServer(serverName, configFor('pi', 'node'));
}
