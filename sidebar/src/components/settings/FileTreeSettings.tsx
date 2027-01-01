import { LinkExternalIcon } from '@primer/octicons-react'
import type { Option } from 'components/Inputs/SelectInput'
import { useConfigs } from 'containers/ConfigsContext'
import React from 'react'
import type { Config } from 'utils/config/helper'
import { SiteIconSettings } from './SiteIconSettings'
import { SettingsSection } from './SettingsSection'
import { SimpleConfigFieldCheckbox } from './SimpleConfigField/Checkbox'
import { SimpleConfigFieldSelect } from './SimpleConfigField/SelectInput'

const iconOptions: Option<Config['icons']>[] = [
  { key: 'rich', value: 'rich', label: 'VS Code' },
  { key: 'dim', value: 'dim', label: 'VS Code mono' },
  { key: 'native', value: 'native', label: 'GitHub' },
  { key: 'material', value: 'material', label: 'Material' },
]

export function FileTreeSettings() {
  const { icons } = useConfigs().value
  return (
    <SettingsSection title="File tree">
      <SimpleConfigFieldSelect
        field={{ key: 'icons', label: 'File icons' }}
        options={iconOptions}
      />
      <SiteIconSettings material={icons === 'material'} />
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
      <SimpleConfigFieldCheckbox
        field={{
          key: 'compactFileTree',
          label: 'Compact layout',
          tooltip: 'More files, less space',
          showHint: true,
        }}
      />
      <SimpleConfigFieldCheckbox
        field={{
          key: 'compressSingletonFolder',
          label: 'Compress single-child folders',
          tooltip: 'Show folders and their only child folder as one row.',
        }}
      />
      <SimpleConfigFieldCheckbox
        field={{
          key: 'restoreExpandedFolders',
          label: 'Restore expanded folders',
          tooltip: 'Restore previously expanded folders when you clear search.',
        }}
      />
      <SimpleConfigFieldSelect
        field={{
          key: 'recursiveToggleFolder',
          label: 'Recursive toggle',
          tooltip: 'Hold this key while toggling a folder to include its descendants.',
          showHint: true,
        }}
        options={[
          { key: 'shift', value: 'shift', label: 'Shift' },
          { key: 'alt', value: 'alt', label: 'Alt' },
        ]}
      />
    </SettingsSection>
  )
}
