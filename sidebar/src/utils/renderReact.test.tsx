import React from 'react'
import { renderReact } from './general'
it('returns a committed, detachable DOM element for a host page', async () => {
  const node = await renderReact(<button aria-label="Copy snippet">Copy</button>)
  document.body.appendChild(node)
  expect(document.querySelector('button[aria-label="Copy snippet"]')?.textContent).toBe('Copy')
  document.body.removeChild(node)
})
