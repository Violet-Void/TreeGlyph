import { useTheme } from '@primer/react'
import { TreeChevron } from 'components/TreeChevron'
import { useConfigs } from 'containers/ConfigsContext'
import { platform } from 'platforms'
import React, { useMemo, useRef } from 'react'
import { cx } from 'utils/cx'
import { cancelEvent } from 'utils/DOMHelper'
import { getFileIconURL, getFolderIconURL } from 'utils/parseIconMapCSV'
import { getNodeBaseName } from 'utils/treeParser'
import { Icon } from '../Icon'

function getIconType(node: TreeNode) {
  switch (node.type) {
    case 'tree':
      return 'folder'
    case 'commit':
      return 'submodule'
    default:
      return node.name.replace(/.*\./, '.')
  }
}

type Props = {
  node: TreeNode
  onClick(event: React.MouseEvent<HTMLElement, MouseEvent>, node: TreeNode): void
  onFocus(event: React.FocusEvent<HTMLElement, Element>, node: TreeNode): void
  depth: number
  expanded: boolean
  focused: boolean
  loading: boolean
  renderActions?(node: TreeNode): React.ReactNode
  renderLabelText(node: TreeNode): React.ReactNode
  style?: React.CSSProperties
}

export const Node = React.memo(function Node({
  node,
  depth,
  expanded,
  focused,
  loading,
  renderActions,
  renderLabelText,
  style,
  onClick,
  onFocus,
}: Props) {
  const { compactFileTree: compact, icons } = useConfigs().value
  const materialIconEnabled = icons === 'material' && node.type !== 'commit'
  // Compressed singleton folders carry a joined display label (`Safari/TreeGlyph`)
  // as `node.name`, while the companion resolves associations from the
  // basename, so keep `node.name` for the visible label only.
  const materialFileName = materialIconEnabled ? getNodeBaseName(node) : undefined
  const ref = useRef<HTMLDivElement>(null)
  return (
    <a
      href={node.url}
      onClick={event => onClick(event, node)}
      onFocus={event => onFocus(event, node)}
      className={cx(`node-item`, { focused, disabled: node.accessDenied, expanded, compact })}
      style={{ ...style, paddingLeft: `${10 + (compact ? 10 : 20) * depth}px` }}
      title={node.path}
      aria-expanded={node.type === 'tree' ? expanded : undefined}
      data-treeglyph-material-filename={materialFileName}
      data-treeglyph-material-type={materialIconEnabled ? node.type : undefined}
      data-treeglyph-material-expanded={materialIconEnabled ? String(expanded) : undefined}
      data-treeglyph-material-symlink={materialIconEnabled && node.symlink ? 'true' : undefined}
      target={node.type === 'commit' ? '_blank' : undefined}
      rel="noopener noreferrer"
      {...(node.type === 'blob' ? platform.delegateFastRedirectAnchorProps?.({ node }) : null)}
    >
      <div className={'node-item-label'}>
        <NodeItemIcon node={node} open={expanded} loading={loading} />
        {renderLabelText(node)}
      </div>
      {renderActions && (
        <div
          ref={ref}
          className={'actions'}
          onClick={e => {
            // exclude elements mounted outside but still bubbles event through react to here
            if (e.target instanceof Element && ref.current?.contains(e.target)) cancelEvent(e)
          }}
        >
          {renderActions(node)}
        </div>
      )}
    </a>
  )
})

const NodeItemIcon = React.memo(function NodeItemIcon({
  node,
  open = false,
  loading,
}: {
  node: TreeNode
  open?: boolean
  loading?: boolean
}) {
  const { icons } = useConfigs().value
  const { resolvedColorScheme } = useTheme()

  const src = useMemo(
    () => (node.type === 'tree' ? getFolderIconURL(node, open) : getFileIconURL(node)),
    [node, open],
  )
  const iconType = useMemo(() => getIconType(node), [node])

  const disclosure = node.type === 'tree' ? (
    <span className="node-item-disclosure" aria-hidden="true">
      {loading ? <Icon type="loading" /> : <TreeChevron />}
    </span>
  ) : null
  if (icons === 'native') return disclosure || <Icon type={iconType} />
  return (
    <>
      {disclosure || <span className="node-item-disclosure" aria-hidden="true" />}
      {node.type === 'commit' ? (
        <Icon type={iconType} />
      ) : (
        <img
          key={icons === 'material' ? icons + resolvedColorScheme : icons}
          alt={node.name}
          className={cx('node-item-icon', { dim: icons === 'dim' })}
          data-treeglyph-material-icon={icons === 'material' ? 'true' : undefined}
          src={src}
        />
      )}
    </>
  )
})
