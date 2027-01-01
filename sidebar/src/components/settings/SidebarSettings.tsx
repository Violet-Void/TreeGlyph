import { SimpleConfigFieldCheckbox } from 'components/settings/SimpleConfigField/Checkbox'
import { useConfigs } from 'containers/ConfigsContext'
import React, { useRef, useState } from 'react'
import { platform } from 'platforms'
import { SelectInput } from 'components/Inputs/SelectInput'
import { appearanceStore, useAppearance } from 'containers/Theme'
import { appearanceLabels, appearanceOptions } from '../../../../src/shared/appearance'
import { subIO } from 'utils/general'
import { KeyboardShortcutSetting } from './KeyboardShortcutSetting'
import { SettingsSection } from './SettingsSection'
import { SimpleConfigFieldSelect } from './SimpleConfigField/SelectInput'

export function SidebarSettings() {
  const { sidebarToggleMode } = useConfigs().value

  const appearance = useAppearance()
  const latestSave = useRef(0)
  const [failedToSave, setFailedToSave] = useState(false)
  return (
    <SettingsSection title={'Sidebar'}>
      <SelectInput
        label="TreeGlyph appearance"
        value={appearance}
        onChange={value => {
          const attempt = ++latestSave.current
          setFailedToSave(false)
          void appearanceStore.set(value).catch(() => {
            if (latestSave.current === attempt) setFailedToSave(true)
          })
        }}
        options={appearanceOptions.map(key => ({
          key,
          value: key,
          label: appearanceLabels[key],
        }))}
      />
      {failedToSave && <span role="alert">Could not save your appearance. Try again.</span>}
      <KeyboardShortcutSetting
        label={'Keyboard shortcut for toggle sidebar'}
        {...subIO(useConfigs(), 'shortcut')}
      />
      <KeyboardShortcutSetting
        label={'Keyboard shortcut for focus search input'}
        {...subIO(useConfigs(), 'focusSearchInputShortcut')}
      />
      <SimpleConfigFieldSelect
        field={{
          key: 'sidebarPlacement',
          label: 'Sidebar placement',
          tooltip: 'Change the position of the sidebar',
        }}
        options={[
          {
            key: 'left',
            value: 'left',
            label: 'Left',
          },
          {
            key: 'right',
            value: 'right',
            label: 'Right',
          },
        ]}
      />
      {platform.watchNativeColumn && (
        <SimpleConfigFieldCheckbox field={{
          key: 'useNativeCodeColumn',
          label: 'Use GitHub’s file column (experimental)',
          tooltip: 'Reuse GitHub’s left Files pane on code and review pages. Elsewhere, keep your chosen side; reviews without a reserved pane use a drawer.',
        }} />
      )}
      <SimpleConfigFieldCheckbox
        field={{
          key: 'intelligentToggle',
          label: 'Auto expand',
          disabled: sidebarToggleMode === 'float',
          tooltip: `TreeGlyph will expand when exploring source files, pull requests, etc. And collapse otherwise.${
            sidebarToggleMode === 'float' ? '\nNow disabled as sidebar is in float mode.' : ''
          }`,
          overwrite: {
            value: enabled => (sidebarToggleMode === 'float' ? false : enabled === null),
            onChange: checked => (checked ? null : true),
          },
        }}
      />
      <SimpleConfigFieldSelect
        field={{
          key: 'deferToNativeFileTree',
          label: 'Preferred tree on auto-expand',
          disabled: sidebarToggleMode === 'float',
          tooltip: "Auto uses TreeGlyph on code pages and keeps GitHub’s PR tree by default. With the experimental file column, Auto opens TreeGlyph in a supported Files changed pane; other review pages use a manual drawer.",
        }}
        options={[
          { key: 'auto', value: null, label: 'Auto (code / PR review)' },
          { key: 'native', value: true, label: 'Prefer GitHub’s tree' },
          { key: 'treeglyph', value: false, label: 'Prefer TreeGlyph' },
        ]}
      />
    </SettingsSection>
  )
}
