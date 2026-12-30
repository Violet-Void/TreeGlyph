import React from 'react'

// The row or toolbar button remains the only target; these marks are decorative.
export function TreeChevron({ back = false }: { back?: boolean }) {
  return (
    <svg aria-hidden="true" focusable="false" className="treeglyph-chevron" width="16"
      height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
      <path d={back ? 'M9.5 4.25 5.75 8l3.75 3.75' : 'm6.25 4.25 3.75 3.75-3.75 3.75'} />
    </svg>
  )
}

export function BackChevron() { return <TreeChevron back /> }

export function CollapsePanelIcon() {
  return (
    <svg aria-hidden="true" focusable="false" className="treeglyph-collapse-panel-icon"
      width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor"
      strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="4" width="15" height="12" rx="2.25" />
      <path d="M13 4.5v11m-6.25-8 2.5 2.5-2.5 2.5" />
    </svg>
  )
}
