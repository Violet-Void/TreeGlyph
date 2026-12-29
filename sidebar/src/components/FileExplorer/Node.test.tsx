import { vi } from 'vitest'
import { render } from '@testing-library/react'
import { Node } from 'components/FileExplorer/Node'
import React from 'react'

const mockConfig: { icons: string } = { icons: 'material' }

vi.mock('containers/ConfigsContext', () => ({
  useConfigs: () => ({ value: mockConfig, onChange: vi.fn() }),
}))
vi.mock('platforms', () => ({ platform: {} }))
vi.mock('utils/parseIconMapCSV', () => ({
  getFileIconURL: () => 'file.svg',
  getFolderIconURL: () => 'folder.svg',
}))

const renderNode = (node: TreeNode) =>
  render(
    <Node
      node={node}
      depth={1}
      expanded={false}
      focused={false}
      loading={false}
      onClick={() => {}}
      onFocus={() => {}}
      renderLabelText={target => target.name}
    />,
  )

beforeEach(() => {
  mockConfig.icons = 'material'
})

it('publishes the basename of a compressed folder, not its joined label', () => {
  const { container } = renderNode({ name: 'src/components', path: 'src/components', type: 'tree' })
  const row = container.querySelector('.node-item')

  // The companion resolves associations from the attribute; the row keeps the
  // joined label as its visible text and title.
  expect(row?.getAttribute('data-treeglyph-material-filename')).toBe('components')
  expect(row?.getAttribute('data-treeglyph-material-type')).toBe('tree')
  expect(row?.getAttribute('title')).toBe('src/components')
  expect(row?.textContent).toContain('src/components')
})

it('publishes the basename of a file row', () => {
  const { container } = renderNode({ name: 'index.ts', path: 'src/index.ts', type: 'blob' })
  const row = container.querySelector('.node-item')

  expect(row?.getAttribute('data-treeglyph-material-filename')).toBe('index.ts')
  expect(row?.getAttribute('data-treeglyph-material-type')).toBe('blob')
})

it('drops the Material attributes outside Material icon mode', () => {
  mockConfig.icons = 'rich'
  const { container } = renderNode({ name: 'components', path: 'src/components', type: 'tree' })
  const row = container.querySelector('.node-item')

  expect(row?.hasAttribute('data-treeglyph-material-filename')).toBe(false)
  expect(row?.hasAttribute('data-treeglyph-material-type')).toBe(false)
  expect(row?.hasAttribute('data-treeglyph-material-expanded')).toBe(false)
})
