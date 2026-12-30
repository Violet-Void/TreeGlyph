import { ConfigKeys } from 'utils/config/helper'

export type SimpleConfigField<Key extends ConfigKeys> = {
  key: Key
  label: string
  tooltip?: string
  showHint?: boolean
  disabled?: boolean
}
