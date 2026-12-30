import React, { useId } from 'react'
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
  children,
}: React.PropsWithChildren<{
  title: string
  hint?: string
}>) {
  return (
    <details className="settings-disclosure">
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
