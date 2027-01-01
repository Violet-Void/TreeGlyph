import { useConfigs } from 'containers/ConfigsContext'
import React, { useId } from 'react'
import { platform } from 'platforms'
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
      {platform.watchNativeColumn && (
        <SimpleConfigFieldCheckbox
          field={{
            key: 'useNativeCodeColumn',
            label: 'Use GitHub’s file column (experimental)',
            tooltip: 'Reuse GitHub’s left Files pane on code and review pages. Elsewhere, keep your chosen side; reviews without a reserved pane use a drawer.',
            showHint: true,
          }}
        />
      )}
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
            'Auto uses TreeGlyph on code pages and keeps GitHub’s PR tree by default. With the experimental file column, Auto opens TreeGlyph in a supported Files changed pane; other review pages use a manual drawer.',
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
