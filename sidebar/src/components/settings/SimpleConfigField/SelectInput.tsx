import { SelectInput, SelectInputProps } from 'components/Inputs/SelectInput'
import { useConfigs } from 'containers/ConfigsContext'
import React from 'react'
import { Config, ConfigKeys } from 'utils/config/helper'
import { SimpleConfigField } from '.'

export function SimpleConfigFieldSelect<Key extends ConfigKeys>({
  field,
  options,
}: {
  field: SimpleConfigField<Key>
  options: SelectInputProps<Config[Key]>['options']
}) {
  const config = useConfigs()
  return (
    <SelectInput
      label={field.label}
      hint={field.tooltip}
      showHint={field.showHint}
      disabled={field.disabled}
      value={config.value[field.key]}
      options={options}
      onChange={value => config.onChange({ [field.key]: value })}
    />
  )
}
