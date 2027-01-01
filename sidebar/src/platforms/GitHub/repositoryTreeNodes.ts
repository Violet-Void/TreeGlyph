/** Convert one REST tree response without re-encoding a path for each link on its row. */
export function repositoryTreeNodes(
  items: GitHubAPI.TreeItem[],
  repositoryUrl: string,
  branch: string,
  treeSha: string,
): TreeNode[] {
  const rawPrefix = `${repositoryUrl}/raw/${branch}/`
  return items.map(item => {
    const path = item.path || ''
    // Common unreserved paths need no escaping. Others must keep "/" delimiters
    // and encode literal percent, hash, query, Unicode, etc., exactly once per segment.
    const encoded = /[^a-zA-Z0-9._~/-]/.test(path)
      ? path.split('/').map(encodeURIComponent).join('/')
      : path
    const base = `${repositoryUrl}/${item.type ?? 'blob'}/`
    return {
      path,
      type: item.type || 'blob',
      symlink: item.mode === '120000',
      name: path.slice(path.lastIndexOf('/') + 1),
      url: item.url && item.type && path ? `${base}${branch}/${encoded}` : undefined,
      permalink: `${base}${treeSha}/${encoded}`,
      rawLink: item.url && item.type === 'blob' && path ? rawPrefix + encoded : undefined,
      contents: item.type === 'tree' ? [] : undefined,
      sha: item.sha,
    }
  })
}
