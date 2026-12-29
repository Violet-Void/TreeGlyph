// Local diagnostics only. A standalone extension must not send repository
// names, URLs, credentials or runtime errors to a former project's account.
const reported = new Set<string>()
export async function raiseError(error: Error, _context?: unknown) {
  // Context can contain repository or account information. Never log or send it.
  void _context
  if (reported.size >= 10 || reported.has(error.message)) return
  reported.add(error.message)
  console.warn('[TreeGlyph]', error.message)
}
