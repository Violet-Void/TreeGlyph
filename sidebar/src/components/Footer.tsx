import { GearIcon, SyncIcon } from '@primer/octicons-react'
import { ReloadContext } from 'containers/ReloadContext'
import { VERSION } from 'env'
import React, { useContext } from 'react'
import { RoundIconButton } from './RoundIconButton'

type Props = {
  toggleShowSettings: () => void
}

export function Footer(props: Props) {
  const { toggleShowSettings } = props
  const reload = useContext(ReloadContext)
  return (
    <div className={'treeglyph-footer'}>
      <div className="treeglyph-footer-section">
        <span className="version">TreeGlyph {VERSION}</span>
      </div>
      <div>
        <RoundIconButton
          aria-label={'Reload'}
          icon={SyncIcon}
          iconColor="fg.muted"
          onClick={() => reload()}
        />
        <RoundIconButton
          aria-label={'Settings'}
          icon={GearIcon}
          iconColor="fg.muted"
          onClick={toggleShowSettings}
        />
      </div>
    </div>
  )
}
