import { randomBytes } from 'node:crypto';
import { configFor } from './harness-config.mjs';

// Load explicitly with pi -e; nothing in .pi/extensions is auto-discovered.
export default function treeglyphInspector(pi) {
  // Pi gives file-defined servers precedence over an extension's registration.
  // Use a fresh inspector namespace rather than borrowing a configured name.
  const name = `treeglyph_${randomBytes(12).toString('hex')}`;
  // Pi also ships a standalone binary: its process.execPath need not be Node.
  pi.registerMcpServer(name, configFor('pi', 'node'));
}
