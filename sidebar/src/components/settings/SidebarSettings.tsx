import { useConfigs } from 'containers/ConfigsContext'
import React, { useId } from 'react'
import { SettingsSection } from './SettingsSection'
import { SimpleConfigFieldCheckbox } from './SimpleConfigField/Checkbox'
import { SimpleConfigFieldSelect } from './SimpleConfigField/SelectInput'

export function SidebarSettings() {
  const config = useConfigs()
  const { sidebarPlacement, sidebarToggleMode } = config.value
  const placementId = useId()
  const floating = sidebarToggleMode === 'float'
  return (
    <SettingsSection title="Sidebar">
      <div className="settings-field">
        <span id={placementId} className="settings-field-copy">
          Placement
        </span>
        <div className="settings-segments" role="radiogroup" aria-labelledby={placementId}>
          {(['left', 'right'] as const).map(value => (
            <label key={value}>
              <input
                type="radio"
                name={placementId}
                value={value}
                checked={sidebarPlacement === value}
                onChange={() => config.onChange({ sidebarPlacement: value })}
              />
              <span>{value === 'left' ? 'Left' : 'Right'}</span>
            </label>
          ))}
        </div>
      </div>
      <SimpleConfigFieldCheckbox
        field={{
          key: 'intelligentToggle',
          label: 'Auto expand',
          disabled: floating,
          tooltip: floating
            ? 'Pin the sidebar to use auto expand.'
            : 'Open on source and review pages; collapse elsewhere.',
          showHint: floating,
          overwrite: {
            value: enabled => !floating && enabled === null,
            onChange: checked => (checked ? null : true),
          },
        }}
      />
      <SimpleConfigFieldSelect
        field={{
          key: 'deferToNativeFileTree',
          label: 'Preferred tree',
          disabled: floating,
          tooltip:
            'Auto uses TreeGlyph on code pages and keeps GitHub’s changed-files tree on pull requests.',
          showHint: true,
        }}
        options={[
          { key: 'auto', value: null, label: 'Auto' },
          { key: 'native', value: true, label: 'GitHub' },
          { key: 'treeglyph', value: false, label: 'TreeGlyph' },
        ]}
      />
    </SettingsSection>
  )
}
