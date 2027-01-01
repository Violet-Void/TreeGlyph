import { RoundIconButton } from 'components/RoundIconButton'
import { BackChevron } from 'components/TreeChevron'
import { useConfigs } from 'containers/ConfigsContext'
import { ReloadContext } from 'containers/ReloadContext'
import { SideBarStateContext } from 'containers/SideBarState'
import { useAppearance } from 'containers/Theme'
import { platform } from 'platforms'
import { GitHub } from 'platforms/GitHub'
import React, { useContext } from 'react'
import { useUpdateEffect } from 'react-use'
import { subIO } from 'utils/general'
import { useLoadedContext } from 'utils/hooks/useLoadedContext'
import { appearanceLabels } from '../../../../src/shared/appearance'
import { AccessTokenSettings } from './AccessTokenSettings'
import { AppearanceSettings } from './AppearanceSettings'
import { FileTreeSettings } from './FileTreeSettings'
import { KeyboardShortcutSetting } from './KeyboardShortcutSetting'
import { SettingsDisclosure, SettingsSection } from './SettingsSection'
import { SidebarSettings } from './SidebarSettings'
import { SimpleConfigFieldCheckbox } from './SimpleConfigField/Checkbox'

export function SettingsBarContent({ toggleShow }: { toggleShow: () => void }) {
  const reload = useContext(ReloadContext)
  const config = useConfigs()
  const appearance = useAppearance()
  const sidebarState = useLoadedContext(SideBarStateContext).value
  const revealToken = sidebarState === 'getting-access-token' || sidebarState === 'error-due-to-auth'
  useUpdateEffect(() => {
    window.location.reload()
  }, [config.value.pjaxMode])

  return (
    <section
      id="treeglyph-sidebar-settings"
      aria-label="TreeGlyph settings"
      className="treeglyph-settings-bar"
    >
      <div className="treeglyph-settings-bar-header">
        <RoundIconButton
          autoFocus
          aria-label="Close settings"
          onClick={toggleShow}
          size="medium"
          icon={BackChevron}
          color="fg.default"
        />
        <div>
          <h2 className="treeglyph-settings-bar-title">Settings</h2>
          <p>File tree preferences</p>
        </div>
        <span className="settings-theme-badge">{appearanceLabels[appearance]}</span>
      </div>
      <div className="treeglyph-settings-bar-content">
        <AppearanceSettings />
        <FileTreeSettings />
        <SidebarSettings />
        <SettingsSection title="Advanced">
          <SettingsDisclosure title="PR review & shortcuts" hint="Comments, diffs, key bindings">
            <SimpleConfigFieldCheckbox
              field={{
                key: 'commentToggle',
                label: 'Show PR file comments',
                tooltip: 'Show the comment count beside each changed file.',
              }}
            />
            <SimpleConfigFieldCheckbox
              field={{
                key: 'showDiffInText',
                label: 'Show PR diff counts',
                tooltip: 'Use numeric additions and deletions instead of a diff indicator.',
              }}
            />
            <KeyboardShortcutSetting
              label="Toggle sidebar shortcut"
              {...subIO(config, 'shortcut')}
            />
            <KeyboardShortcutSetting
              label="Focus search shortcut"
              {...subIO(config, 'focusSearchInputShortcut')}
            />
          </SettingsDisclosure>
          <SettingsDisclosure
            title="Access token"
            hint="Access for this host"
            reveal={revealToken}
          >
            <AccessTokenSettings />
          </SettingsDisclosure>
          {platform === GitHub && (
            <SettingsDisclosure title="GitHub tools" hint="Code folding, snippets, navigation">
              <SimpleConfigFieldCheckbox
                field={{
                  key: 'codeFolding',
                  label: 'Fold source code button',
                  tooltip: 'Fold unchanged code sections where this host supports it.',
                }}
              />
              <SimpleConfigFieldCheckbox
                field={{
                  key: 'copySnippetButton',
                  label: 'Copy snippet button',
                  tooltip: 'Add a copy control beside supported code blocks.',
                }}
              />
              <SimpleConfigFieldCheckbox
                field={{
                  key: 'pjaxMode',
                  label: 'Native PJAX mode',
                  tooltip:
                    'Keep enabled unless TreeGlyph crashes after redirecting. Changing this reloads the page.',
                  overwrite: {
                    value: pjaxMode => pjaxMode === 'native',
                    onChange: checked => (checked ? 'native' : 'pjax-api'),
                  },
                }}
              />
            </SettingsDisclosure>
          )}
        </SettingsSection>
        <button type="button" className="settings-reload" onClick={reload}>
          Reload TreeGlyph
        </button>
      </div>
    </section>
  )
}
