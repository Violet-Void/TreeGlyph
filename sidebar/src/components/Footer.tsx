import { GearIcon } from '@primer/octicons-react'
import { VERSION } from 'env'
import React from 'react'
import { RoundIconButton } from './RoundIconButton'

type Props = {
  gearRef: React.Ref<HTMLButtonElement>
  showSettings: boolean
  toggleShowSettings: () => void
}

export function Footer(props: Props) {
  const { gearRef, showSettings, toggleShowSettings } = props
  return (
    <div className={'treeglyph-footer'}>
      <div className="treeglyph-footer-section">
        <span className="version">TreeGlyph {VERSION}</span>
      </div>
      <div>
        <RoundIconButton
          ref={gearRef}
          aria-expanded={showSettings}
          aria-controls={showSettings ? 'treeglyph-sidebar-settings' : undefined}
          aria-label={'Settings'}
          icon={GearIcon}
          iconColor="fg.muted"
          onClick={toggleShowSettings}
        />
      </div>
    </div>
  )
}
