const isFolder = (node: TreeNode) => node.type === 'tree'
const isNotFolder = (node: TreeNode) => node.type !== 'tree'

/**
 * Basename of a node's path. Compressed singleton folders carry the joined
 * chain (`src/components`) as `name`, so the name is only a fallback.
 */
export function getNodeBaseName(node: TreeNode) {
  return node.path.split('/').pop() || node.name
}

export function sortFoldersToFront(root: TreeNode) {
  const nodes = root.contents
  if (nodes) {
    nodes.splice(0, Infinity, ...nodes.filter(isFolder), ...nodes.filter(isNotFolder))
    nodes.forEach(sortFoldersToFront)
  }
}

export function findGitModules(root: TreeNode) {
  if (root.contents) {
    const modulesFile = root.contents.find(content => content.name === '.gitmodules')
    if (modulesFile) {
      return modulesFile
    }
  }
  return null
}
