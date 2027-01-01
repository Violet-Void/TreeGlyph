import { SelectInput } from 'components/Inputs/SelectInput'
import { appearanceStore, useAppearance } from 'containers/Theme'
import React, { useRef, useState } from 'react'
import { appearanceLabels, appearanceOptions } from '../../../../src/shared/appearance'
import { SettingsSection } from './SettingsSection'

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
    </SettingsSection>
  )
}
