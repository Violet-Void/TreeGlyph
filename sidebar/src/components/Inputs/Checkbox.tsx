import React from 'react'
import { SettingField } from './SettingField'

type Props = IO<boolean> & { label: string; disabled?: boolean; hint?: string; showHint?: boolean }

export function Checkbox({ label, value, onChange, disabled, hint, showHint }: Props) {
  return (
    <SettingField label={label} hint={hint} showHint={showHint}>
      {props => (
        <input
          {...props}
          className="settings-switch"
          type="checkbox"
          role="switch"
          disabled={disabled}
          checked={value}
          onChange={event => onChange(event.currentTarget.checked)}
        />
      )}
    </SettingField>
  )
}
