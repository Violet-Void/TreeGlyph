import React, { useId, useLayoutEffect, useRef } from 'react'
import { TreeChevron } from 'components/TreeChevron'

export function SettingsSection({ title, children }: React.PropsWithChildren<{ title: string }>) {
  const id = useId()
  return (
    <section className="settings-section" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <div className="settings-card">{children}</div>
    </section>
  )
}

export function SettingsDisclosure({
  title,
  hint,
  reveal,
  children,
}: React.PropsWithChildren<{
  title: string
  hint?: string
  reveal?: boolean
}>) {
  const ref = useRef<HTMLDetailsElement>(null)
  // Reveal new progress once, then leave the native disclosure under user control.
  useLayoutEffect(() => {
    if (reveal && ref.current) ref.current.open = true
  }, [reveal])
  return (
    <details ref={ref} className="settings-disclosure">
      <summary>
        <span>
          {title}
          {hint && <span className="settings-caption">{hint}</span>}
        </span>
        <TreeChevron />
      </summary>
      <div className="settings-detail-body">{children}</div>
    </details>
  )
}
