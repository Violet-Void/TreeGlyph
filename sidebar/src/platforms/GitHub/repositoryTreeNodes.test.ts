import { repositoryTreeNodes } from './repositoryTreeNodes'

const repo = 'https://code.example.test:8443/owner/project'
const branch = 'feature/sidebar-v2'
const treeSha = 'a'.repeat(40)
function item(path: string, type: GitHubAPI.TreeItem['type'] = 'blob', mode = '100644'): GitHubAPI.TreeItem {
  // REST API links point at a different origin; displayed and copied URLs belong to the page.
  return { path, type, mode, size: 12, sha: 'b'.repeat(40), url: 'https://api.example.test/git/object' }
}

test('retains the page origin, branch and immutable SHA across every file link', () => {
  const path = "source/100%2F - café/🦊#?.ts"
  const suffix = 'source/100%252F%20-%20caf%C3%A9/%F0%9F%A6%8A%23%3F.ts'
  const [file] = repositoryTreeNodes([item(path, 'blob', '120000')], repo, branch, treeSha)
  expect(file).toEqual({
    path, name: '🦊#?.ts', type: 'blob', sha: 'b'.repeat(40), symlink: true,
    url: `${repo}/blob/${branch}/${suffix}`, permalink: `${repo}/blob/${treeSha}/${suffix}`,
    rawLink: `${repo}/raw/${branch}/${suffix}`, contents: undefined,
  })
})

test.each(['.github/workflows/check_ci-1.yml', 'src/a~b', "x/!'()*+&:;@= $,[]", 'deep//dir/name/'])(
  'matches the original segment-wise encoding of %j for blobs, directories and submodules', path => {
    const encoded = path.split('/').map(encodeURIComponent).join('/')
    for (const [type, mode] of [['blob', '100644'], ['tree', '040000'], ['commit', '160000']] as const) {
      const [node] = repositoryTreeNodes([item(path, type, mode)], repo, branch, treeSha)
      expect(node.url).toBe(`${repo}/${type}/${branch}/${encoded}`)
      expect(node.permalink).toBe(`${repo}/${type}/${treeSha}/${encoded}`)
      expect(node.rawLink).toBe(type === 'blob' ? `${repo}/raw/${branch}/${encoded}` : undefined)
      expect(node.contents).toEqual(type === 'tree' ? [] : undefined)
      expect(node.name).toBe(path.split('/').pop())
    }
  },
)

test('unlinked and empty items still have a permalink but never expose navigation or raw actions', () => {
  const [unlinked, empty] = repositoryTreeNodes([{ ...item('note.md'), url: '' }, item('')], repo, branch, treeSha)
  expect(unlinked).toMatchObject({ url: undefined, rawLink: undefined, permalink: `${repo}/blob/${treeSha}/note.md` })
  expect(empty).toMatchObject({ url: undefined, rawLink: undefined, permalink: `${repo}/blob/${treeSha}/` })
})
