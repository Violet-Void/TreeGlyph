import { useConfigs } from 'containers/ConfigsContext'
import React from 'react'
import { Config, ConfigKeys } from 'utils/config/helper'
import { SimpleConfigField } from '.'
import { Checkbox } from '../../Inputs/Checkbox'

type SwitchField<Key extends ConfigKeys> = SimpleConfigField<Key> &
  (
    | {
        overwrite: {
          value: (stored: Config[Key]) => boolean
          onChange: (checked: boolean) => Config[Key]
        }
      }
    | (Config[Key] extends boolean ? { overwrite?: undefined } : never)
  )

export function SimpleConfigFieldCheckbox<Key extends ConfigKeys>({
  field,
}: {
  field: SwitchField<Key>
}) {
  const config = useConfigs()
  const stored = config.value[field.key]
  return (
    <Checkbox
      label={field.label}
      hint={field.tooltip}
      showHint={field.showHint}
      disabled={field.disabled}
      value={field.overwrite ? field.overwrite.value(stored) : stored === true}
      onChange={checked =>
        config.onChange({
          [field.key]: field.overwrite ? field.overwrite.onChange(checked) : checked,
        })
      }
    />
  )
}
