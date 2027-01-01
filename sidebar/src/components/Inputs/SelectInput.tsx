import React from 'react'
import { TreeChevron } from '../TreeChevron'
import { SettingField } from './SettingField'

export type Option<T> = { key: string; label: string; value: T }
export type SelectInputProps<T> = IO<T> & {
  label: string
  disabled?: boolean
  trustedOnly?: boolean
  hint?: string
  showHint?: boolean
  options: Option<T>[]
}

export function SelectInput<T>({
  value,
  onChange,
  label,
  options,
  disabled,
  trustedOnly,
  hint,
  showHint,
}: SelectInputProps<T>) {
  return (
    <SettingField label={label} hint={hint} showHint={showHint}>
      {props => (
        <span className="settings-select">
          <select
            {...props}
            disabled={disabled}
            value={options.find(option => option.value === value)?.key}
            onChange={event => {
              if (trustedOnly && !event.nativeEvent.isTrusted) return
              const next = options.find(option => option.key === event.currentTarget.value)
              if (next) onChange(next.value)
            }}
          >
            {options.map(option => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
          <TreeChevron />
        </span>
      )}
    </SettingField>
  )
}
