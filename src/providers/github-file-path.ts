const rootLinkSelector =
  '[data-testid="breadcrumbs"] a[data-testid="breadcrumbs-repo-link"]';

export function githubBlobPrefix(): string | null {
  const root = document.querySelector<HTMLAnchorElement>(rootLinkSelector);
  if (!root || root.origin !== location.origin) return null;
  const match = root.pathname.match(/^(\/[^/]+\/[^/]+)\/tree\/(.+?)\/?$/);
  return match ? `${root.origin}${match[1]}/blob/${match[2]}/` : null;
}

// Do not use the normalized display name for identity. Collapsing whitespace
// makes two legal Git names indistinguishable and can misclassify reused rows.
function pathForRow(
  path: string | null | undefined,
  rawBasename: string | null | undefined
): string | undefined {
  return path && rawBasename === path.slice(path.lastIndexOf('/') + 1)
    ? path
    : undefined;
}

export function githubFilePath(
  row: HTMLElement,
  blobPrefix: string | null
): string | undefined {
  if (
    row.matches('#treeglyph-root .node-item[data-treeglyph-material-type="blob"]')
  ) {
    return pathForRow(
      row.getAttribute('title'),
      row.getAttribute('data-treeglyph-material-filename')
    );
  }
  if (row.matches('.PRIVATE_TreeView-item-content')) {
    const id = row.closest('[role="treeitem"]')?.id;
    return pathForRow(
      id?.endsWith('-item') ? id.slice(0, -5) : undefined,
      row.querySelector(':scope > .PRIVATE_TreeView-item-content-text')
        ?.textContent
    );
  }
  if (!row.matches('.react-directory-filename-column') || !blobPrefix) return;
  const link = row.querySelector<HTMLAnchorElement>('a[href]');
  if (!link || link.origin !== location.origin) return;
  // Strip the entire repo/ref shown in the breadcrumb, including branch names
  // with slashes. If it doesn't bind this row's URL, don't guess from the URL.
  const target = `${link.origin}${link.pathname}`;
  if (!target.startsWith(blobPrefix)) return;
  try {
    const parts = target
      .slice(blobPrefix.length)
      .split('/')
      .map(decodeURIComponent);
    return parts.some((part) => part.includes('/'))
      ? undefined
      : pathForRow(parts.join('/'), link.textContent);
  } catch {
    return undefined;
  }
}
