import React from 'react'
import { SettingsSection } from './SettingsSection'
import { SimpleConfigFieldCheckbox } from './SimpleConfigField/Checkbox'
import { SimpleConfigFieldSelect } from './SimpleConfigField/SelectInput'

export function FileTreeSettings() {
  return (
    <SettingsSection title="File tree">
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
