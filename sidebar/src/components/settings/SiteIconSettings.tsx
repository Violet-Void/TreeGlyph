import { useTheme } from '@primer/react'
import { SelectInput } from 'components/Inputs/SelectInput'
import React, { useEffect, useRef, useState } from 'react'
import packs from '../../../../src/pack-previews.json'
import { PackPreviewIcon } from './PackPreviewIcon'
import {
  displayDefaults,
  iconSizeLabels,
  iconSizes,
  packLabel,
  watchDisplaySettings,
  type IconSize,
} from '../../../../src/shared/display-settings'

const packOptions = Object.keys(packs)
  .filter(Boolean)
  .map(value => ({ key: value, value, label: packLabel(value) }))
const sizeOptions = iconSizes.map(value => ({ key: value, value, label: iconSizeLabels[value] }))
const inherit = { key: 'inherit', value: 'inherit', label: 'Use default' }
type Field = 'iconSize' | 'iconPack'

export function SiteIconSettings({ material }: { material: boolean }) {
  const host = location.hostname
  const { resolvedColorScheme } = useTheme()
  const [values, setValues] = useState<Record<string, unknown> | null>()
  const [attempt, setAttempt] = useState(0)
  const [errors, setErrors] = useState<Partial<Record<Field, boolean>>>({})
  const writes = useRef({ iconSize: 0, iconPack: 0 })

  useEffect(() => {
    if (host !== 'default') return watchDisplaySettings(browser.storage, host, setValues)
  }, [host, attempt])

  // The key "default" is the shared global scope, never a site override.
  if (host === 'default')
    return <p className="settings-caption">This host uses global icon settings in Options.</p>
  if (!values)
    return values === null ? (
      <button
        type="button"
        className="settings-link"
        onClick={() => {
          setValues(undefined)
          setAttempt(n => n + 1)
        }}
      >
        Retry loading icon settings
      </button>
    ) : (
      <p role="status" className="settings-caption">
        Loading icon settings…
      </p>
    )

  const save = (field: Field, value: string) => {
    const revision = ++writes.current[field]
    const key = `${host}:${field}`
    setErrors(previous => ({ ...previous, [field]: false }))
    void (
      value === inherit.value
        ? browser.storage.sync.remove(key)
        : browser.storage.sync.set({ [key]: value })
    ).catch(() => {
      if (revision === writes.current[field])
        setErrors(previous => ({ ...previous, [field]: true }))
    })
  }
  const sizeValue = (value: unknown) =>
    typeof value === 'string' && iconSizes.includes(value as IconSize)
      ? (value as IconSize)
      : undefined
  const packValue = (value: unknown) =>
    typeof value === 'string' && Object.prototype.hasOwnProperty.call(packs, value)
      ? (value as keyof typeof packs)
      : undefined
  const globalSize = sizeValue(values['default:iconSize']) ?? displayDefaults.iconSize
  const globalPack = packValue(values['default:iconPack']) ?? displayDefaults.iconPack
  const siteSize = sizeValue(values[`${host}:iconSize`])
  const sitePack = packValue(values[`${host}:iconPack`])
  const samples = packs[sitePack ?? globalPack]
  const pixels = { sm: 14, md: 16, lg: 18, xl: 20 }[siteSize ?? globalSize]
  const materialEnabled =
    (values[`${host}:extEnabled`] ?? values['default:extEnabled'] ?? displayDefaults.extEnabled) !==
    false

  return (
    <>
      <p className="settings-caption settings-icon-scope">
        Icon preferences for {host}. Also used by native repository icons.
      </p>
      <SelectInput<string>
        label="Icon size"
        hint={`Global: ${iconSizeLabels[globalSize]}`}
        showHint
        trustedOnly
        value={siteSize ?? inherit.value}
        onChange={value => save('iconSize', value)}
        options={[inherit, ...sizeOptions]}
      />
      {material && (
        <SelectInput<string>
          label="Material pack"
          hint={
            materialEnabled
              ? `Global: ${packLabel(globalPack) || 'Base icons'}. Reload the page to apply pack changes.`
              : 'Material icons are disabled for this site in Options.'
          }
          showHint
          trustedOnly
          disabled={!materialEnabled}
          value={sitePack ?? inherit.value}
          onChange={value => save('iconPack', value)}
          options={
            sitePack === ''
              ? [inherit, { key: 'base', value: '', label: 'Base icons' }, ...packOptions]
              : [inherit, ...packOptions]
          }
        />
      )}
      {material && materialEnabled && (
        <div
          className="settings-pack-preview"
          role="group"
          aria-label="Standard Material pack preview"
        >
          <span className="settings-caption">Preview</span>
          {samples.map(sample => {
            const asset = sample[resolvedColorScheme?.startsWith('light') ? 'light' : 'dark']
            return (
              <PackPreviewIcon
                key={sample.name + ':' + asset}
                asset={asset}
                name={sample.name}
                size={pixels}
              />
            )
          })}
        </div>
      )}
      {Object.values(errors).some(Boolean) && (
        <p role="alert">Could not save icon settings. Try again.</p>
      )}
    </>
  )
}
