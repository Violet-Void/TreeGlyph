import { getNodeBaseName } from './treeParser'

const nodeOf = (name: string, path: string): TreeNode => ({ name, path, type: 'tree' })

it('keeps the basename of a plain node', () => {
  expect(getNodeBaseName(nodeOf('index.ts', 'src/index.ts'))).toBe('index.ts')
})

it('takes the last segment of a compressed folder label', () => {
  // CompressLayer joins the folded chain into `name`; the Material Icons
  // companion resolves associations from the basename instead.
  expect(getNodeBaseName(nodeOf('src/components', 'src/components'))).toBe('components')
})

it('falls back to the name when the path is empty', () => {
  expect(getNodeBaseName(nodeOf('root', ''))).toBe('root')
})
