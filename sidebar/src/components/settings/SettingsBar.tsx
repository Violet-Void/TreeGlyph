import { ChevronDownIcon } from '@primer/octicons-react'
import { Box } from '@primer/react'
import { RoundIconButton } from 'components/RoundIconButton'
import { ReloadContext } from 'containers/ReloadContext'
import { useConfigs } from 'containers/ConfigsContext'
import { platform } from 'platforms'
import { GitHub } from 'platforms/GitHub'
import React, { useContext } from 'react'
import { useUpdateEffect } from 'react-use'
import { useStateIO } from 'utils/hooks/useStateIO'
import { AccessTokenSettings } from './AccessTokenSettings'
import { FileTreeSettings } from './FileTreeSettings'
import { SettingsSection } from './SettingsSection'
import { SidebarSettings } from './SidebarSettings'
import { SimpleConfigField } from './SimpleConfigField'
import { SimpleConfigFieldCheckbox } from './SimpleConfigField/Checkbox'

const moreFields: SimpleConfigField<'copySnippetButton' | 'codeFolding' | 'pjaxMode'>[] =
  platform === GitHub
    ? [
        {
          key: 'codeFolding',
          label: 'Fold source code button',
          tooltip: `Fold unchanged code sections where this host supports it.`,
        },
        {
          key: 'pjaxMode',
          label: 'Native PJAX mode',
          tooltip: 'Please keep it enabled unless TreeGlyph crashes after redirecting',
          overwrite: {
            value: pjaxMode => pjaxMode === 'native',
            onChange: checked => (checked ? 'native' : 'pjax-api'),
          },
        },
        {
          key: 'copySnippetButton',
          label: 'Copy snippet button',
          tooltip: `Adds a copy control beside supported code blocks.`,
        },
      ]
    : []

export function SettingsBarContent({ toggleShow }: { toggleShow: () => void }) {
  const reload = useContext(ReloadContext)
  const useReloadHint = useStateIO<React.ReactNode>('')
  const { value: reloadHint } = useReloadHint

  useUpdateEffect(() => {
    window.location.reload()
  }, [useConfigs().value.pjaxMode])

  return (
    <section
      id="treeglyph-sidebar-settings"
      aria-label="TreeGlyph settings"
      className="treeglyph-settings-bar"
    >
      <div className={'treeglyph-settings-bar-header'}>
        <h2 className={'treeglyph-settings-bar-title'}>Settings</h2>
        <RoundIconButton
          autoFocus
          aria-label="Close settings"
          onClick={toggleShow}
          size="medium"
          iconSize={20}
          icon={ChevronDownIcon}
          color="fg.default"
        />
      </div>
      <Box display="grid" gridGap={4} className={'treeglyph-settings-bar-content'}>
        <div className={'shadow-shelter'} />
        <FileTreeSettings />
        <SidebarSettings />
        <AccessTokenSettings />
        {moreFields.length > 0 && (
          <SettingsSection title={'More'}>
            {moreFields.map(field => (
              <React.Fragment key={field.key}>
                <SimpleConfigFieldCheckbox field={field} />
              </React.Fragment>
            ))}

            {reloadHint && <div className={'hint'}>{reloadHint}</div>}
          </SettingsSection>
        )}

        <button type="button" className="link-button" onClick={reload}>
          Reload TreeGlyph
        </button>
      </Box>
    </section>
  )
}
