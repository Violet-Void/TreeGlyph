import React, { useId } from 'react'

type Props = {
  label: string
  hint?: string
  showHint?: boolean
  children: (props: { id: string; 'aria-describedby'?: string }) => React.ReactNode
}

// Hints belong to the description, not the name. A native label keeps every
// switch/select easy to operate even when its visual control is compact.
export function SettingField({ label, hint, showHint, children }: Props) {
  const id = useId()
  const hintId = hint ? id + '-hint' : undefined
  return (
    <div className="settings-field" title={hint && !showHint ? hint : undefined}>
      <div className="settings-field-copy">
        <label htmlFor={id}>{label}</label>
        {hint && (
          <span id={hintId} className={showHint ? 'settings-caption' : 'settings-sr-only'}>
            {hint}
          </span>
        )}
      </div>
      {children({ id, 'aria-describedby': hintId })}
    </div>
  )
}
