import { VisibleNodes, VisibleNodesGenerator } from '.'
import { searchModes } from '../../components/searchModes/index'
import { prepareVisibleNodes } from './prepare'
import searchResult__json from './searchResults/json.json'
import treeRoot from './treeData.json'
import { getNodeBaseName } from 'utils/treeParser'

const compressSingletonFolder = true
const restoreExpandedFolders = true

async function createGenerator() {
  const generator = new VisibleNodesGenerator({
    root: treeRoot as TreeNode,
    compress: compressSingletonFolder,
    async getTreeData() {
      throw new Error('getTreeData must not run for a populated fixture')
    },
  })
  // Construction starts an async flatten. Drain it before attaching the
  // listener for the search being asserted. No test shares mutable tree state.
  await new Promise<VisibleNodes>(resolve => generator.onNextUpdate(resolve))
  return generator
}

const search = (
  visibleNodesGenerator: VisibleNodesGenerator,
  searchKey: string,
  searchMode: 'regex' | 'fuzzy',
) =>
  new Promise<VisibleNodes>(resolve => {
    const cancel = visibleNodesGenerator.onUpdate(visibleNodes => {
      cancel()
      resolve(visibleNodes)
    })
    visibleNodesGenerator.search(
      searchModes[searchMode].getSearchParams(searchKey),
      restoreExpandedFolders,
    )
  })

describe('VisibleNodesGenerator Regex Search', () => {
  it('finds all nodes when searching regexp /./', async () => {
    const visibleNodesGenerator = await createGenerator()
    for (const node of visibleNodesGenerator.visibleNodes.nodes) {
      await visibleNodesGenerator.toggleExpand(node, true)
    }
    const initialVisibleNodes = visibleNodesGenerator.visibleNodes
    expect(prepareVisibleNodes(await search(visibleNodesGenerator, '.', 'regex')).nodes).toEqual(
      prepareVisibleNodes(initialVisibleNodes).nodes,
    )
  })
})

describe('VisibleNodesGenerator Fuzzy Search', () => {
  it('finds correct nodes when searching path `json`', async () => {
    expect(prepareVisibleNodes(await search(await createGenerator(), 'json', 'fuzzy'))).toEqual(
      searchResult__json,
    )
  })
})

describe('Singleton folder compression', () => {
  it('joins the display label but keeps the deepest path', async () => {
    const root: TreeNode = {
      name: '',
      path: '',
      type: 'tree',
      contents: [
        {
          name: 'src',
          path: 'src',
          type: 'tree',
          contents: [
            {
              name: 'components',
              path: 'src/components',
              type: 'tree',
              contents: [{ name: 'Button.tsx', path: 'src/components/Button.tsx', type: 'blob' }],
            },
          ],
        },
      ],
    }
    const generator = new VisibleNodesGenerator({
      root,
      compress: true,
      async getTreeData() {
        throw new Error(`\`getTreeData\` should not be called`)
      },
    })
    const visibleNodes = await new Promise<VisibleNodes>(resolve => {
      const cancel = generator.onUpdate(nodes => {
        cancel()
        resolve(nodes)
      })
    })
    const [compressed] = visibleNodes.nodes
    // The folded chain is a display label only; the Material Icons companion
    // resolves associations from the basename of the deepest folder.
    expect(compressed.name).toBe('src/components')
    expect(compressed.path).toBe('src/components')
    expect(getNodeBaseName(compressed)).toBe('components')
  })
})

it('expands a known-empty folder in a complete tree without consulting a deferred loader', async () => {
  const folder: TreeNode = { name: 'empty', path: 'empty', type: 'tree', contents: [] }
  let loads = 0
  const generator = new VisibleNodesGenerator({
    root: { name: '', path: '', type: 'tree', contents: [folder] },
    defer: false,
    compress: false,
    async getTreeData() {
      loads++
      return null
    },
  })
  await new Promise<VisibleNodes>(resolve => generator.onNextUpdate(resolve))
  await generator.setExpand(folder, true)
  expect(generator.expandedNodes.has(folder.path)).toBe(true)
  expect(loads).toBe(0)
})
