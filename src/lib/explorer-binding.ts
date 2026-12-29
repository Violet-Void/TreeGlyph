export type ExplorerBinding = { kind: 'file' | 'folder'; name: string };
export const explorerDomain = 'github.com';

export function isExplorerBinding(value: unknown): value is ExplorerBinding {
  if (typeof value !== 'object' || value === null) return false;
  const { kind, name } = value as Partial<ExplorerBinding>;
  // The binding editor assigns a basename, never a path or a wildcard.
  return (
    (kind === 'file' || kind === 'folder') &&
    typeof name === 'string' &&
    name.length > 0 &&
    name.length <= 255 &&
    !name.includes('/') &&
    !name.includes('*') &&
    name === name.trim() &&
    !Array.from(name).some((c) => c.charCodeAt(0) < 32) &&
    name !== '.' &&
    name !== '..' &&
    !Object.hasOwn(Object.prototype, name) &&
    name.toLowerCase() !== '__proto__'
  );
}

export function explorerBindingHash(target: ExplorerBinding): string {
  return `#${new URLSearchParams({ pick: target.kind, name: target.name })}`;
}

export function readExplorerBinding(hash: string): ExplorerBinding | null {
  const values = new URLSearchParams(hash.slice(1));
  const target = { kind: values.get('pick'), name: values.get('name') };
  return isExplorerBinding(target) ? target : null;
}
