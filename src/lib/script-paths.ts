// Folder names, not patterns: "transcripts" and ".bin" are not script folders.
const scriptFolders = new Set(['bin', 'scripts']);

export function isExtensionlessScriptPath(path: string | undefined) {
  if (!path) return false;
  const segments = path.split('/');
  const basename = segments.pop();
  if (!basename || basename.includes('.')) return false;
  return (
    !segments.some((part) => !part || part === '.' || part === '..') &&
    segments.some((part) => scriptFolders.has(part))
  );
}
