import { VisibleNodes, VisibleNodesGenerator } from '.'
import { searchModes } from '../../components/searchModes/index'
import { prepareVisibleNodes } from './prepare'
import searchResult__json from './searchResults/json.json'
import treeRoot from './treeData.json'
import { getNodeBaseName } from 'utils/treeParser'

const compressSingletonFolder = true
const restoreExpandedFolders = true

const visibleNodesGenerator = new VisibleNodesGenerator({
  root: treeRoot as TreeNode,
  compress: compressSingletonFolder,
  async getTreeData() {
    throw new Error(`\`getTreeData\` should not be called`)
  },
})

const search = (searchKey: string, searchMode: 'regex' | 'fuzzy') =>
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

// In Jest, `it`s does not handle async flow as expected,
// there will be errors if the `it`s are in the same `describe`.
// But `describes` run in sequence.

describe('VisibleNodesGenerator Regex Search', () => {
  it('finds all nodes when searching regexp /./', async () => {
    for (const node of visibleNodesGenerator.visibleNodes.nodes) {
      await visibleNodesGenerator.toggleExpand(node, true)
    }
    const initialVisibleNodes = visibleNodesGenerator.visibleNodes
    expect(prepareVisibleNodes(await search('.', 'regex')).nodes).toEqual(
      prepareVisibleNodes(initialVisibleNodes).nodes,
    )
  })
})

describe('VisibleNodesGenerator Fuzzy Search', () => {
  it('finds correct nodes when searching path `json`', async () => {
    expect(prepareVisibleNodes(await search('json', 'fuzzy'))).toEqual(searchResult__json)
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
