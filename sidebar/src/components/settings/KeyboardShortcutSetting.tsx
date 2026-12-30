import React, { useId } from 'react'
import { useUpdateEffect } from 'react-use'
import { cancelEvent } from 'utils/DOMHelper'
import { friendlyFormatShortcut, noop } from 'utils/general'
import { useStateIO } from 'utils/hooks/useStateIO'
import * as keyHelper from 'utils/keyHelper'

type Props = IO<string | undefined> & {
  label: React.ReactNode
}

export function KeyboardShortcutSetting({ label, value, onChange }: Props) {
  const $focused = useStateIO(false)
  const $shortcut = useStateIO(value)
  useUpdateEffect(() => $shortcut.onChange(value), [value])

  const id = useId()

  return (
    <div className="settings-shortcut">
      <label htmlFor={id}>{label}</label>
      <div className="settings-shortcut-control">
        <input
          id={id}
          className="settings-shortcut-input"
          onFocus={() => $focused.onChange(true)}
          onBlur={() => $focused.onChange(false)}
          placeholder={$focused.value ? 'Press key combination' : 'Click here to set'}
          value={friendlyFormatShortcut($shortcut.value)}
          onChange={noop}
          onKeyDown={e => {
            switch (e.key) {
              case 'Esc':
              case 'Tab':
                return
              case 'Delete':
              case 'Backspace':
                // Clear shortcut with backspace
                $shortcut.onChange(undefined)
                return
              default:
                cancelEvent(e)
            }
            $shortcut.onChange(keyHelper.parseEvent(e))
          }}
        />
        <button
          type="button"
          className="settings-small-action"
          disabled={!value && !$shortcut.value}
          onClick={() => onChange(value === $shortcut.value ? undefined : $shortcut.value)}
        >
          {/* Show clear when shortcut equal to input value */}
          {value === $shortcut.value ? 'Clear' : 'Save'}
        </button>
      </div>
    </div>
  )
}
