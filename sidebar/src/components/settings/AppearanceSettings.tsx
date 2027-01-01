import { LinkExternalIcon } from '@primer/octicons-react'
import { SelectInput, type Option } from 'components/Inputs/SelectInput'
import { appearanceStore, useAppearance } from 'containers/Theme'
import React, { useRef, useState } from 'react'
import type { Config } from 'utils/config/helper'
import { appearanceLabels, appearanceOptions } from '../../../../src/shared/appearance'
import { SettingsSection } from './SettingsSection'
import { SimpleConfigFieldSelect } from './SimpleConfigField/SelectInput'

const iconOptions: Option<Config['icons']>[] = [
  { key: 'rich', value: 'rich', label: 'VS Code' },
  { key: 'dim', value: 'dim', label: 'VS Code mono' },
  { key: 'native', value: 'native', label: 'GitHub' },
  { key: 'material', value: 'material', label: 'Material' },
]

export function AppearanceSettings() {
  const appearance = useAppearance()
  const latestSave = useRef(0)
  const [failedToSave, setFailedToSave] = useState(false)
  return (
    <SettingsSection title="Appearance">
      <SelectInput
        label="Theme"
        hint="Tree and extension"
        showHint
        value={appearance}
        onChange={value => {
          const attempt = ++latestSave.current
          setFailedToSave(false)
          void appearanceStore.set(value).catch(() => {
            if (latestSave.current === attempt) setFailedToSave(true)
          })
        }}
        options={appearanceOptions.map(key => ({ key, value: key, label: appearanceLabels[key] }))}
      />
      {failedToSave && <span role="alert">Could not save your appearance. Try again.</span>}
      <SimpleConfigFieldSelect
        field={{ key: 'icons', label: 'File icons' }}
        options={iconOptions}
      />
      <button
        className="settings-link"
        type="button"
        onClick={event => {
          if (event.nativeEvent.isTrusted)
            void browser.runtime.sendMessage({ cmd: 'openTreeGlyphOptions' })
        }}
      >
        Customize icon bindings <LinkExternalIcon size={14} aria-hidden="true" />
      </button>
    </SettingsSection>
  )
}
