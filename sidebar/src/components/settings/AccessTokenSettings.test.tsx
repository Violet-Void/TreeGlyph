import { cleanup, render } from '@testing-library/react'
import React from 'react'
import { vi } from 'vitest'
import { AccessTokenSettings } from './AccessTokenSettings'

vi.mock('containers/ConfigsContext', () => ({
  useConfigs: () => ({ value: {}, onChange: vi.fn() }),
}))
vi.mock('containers/SideBarState', () => ({ SideBarStateContext: {} }))
vi.mock('platforms', () => ({ platform: { isEnterprise: () => false } }))
vi.mock('platforms/Gitea', () => ({ Gitea: {} }))
vi.mock('platforms/Gitee', () => ({ Gitee: {} }))
vi.mock('utils/hooks/useLoadedContext', () => ({ useLoadedContext: () => ({ value: 'idle' }) }))
vi.mock('utils/oauthFlow', () => ({ oauthConfigured: () => false, beginOAuth: vi.fn() }))

const initial = location.href
const dom = (
  globalThis as typeof globalThis & { jsdom: { reconfigure(options: { url: string }): void } }
).jsdom
afterEach(() => {
  cleanup()
  dom.reconfigure({ url: initial })
})
it.each([
  ['https://github.com/acme/demo', true],
  ['https://gitea.example.invalid:8443/acme/demo', false],
  ['https://gitee.com/acme/demo', false],
  ['https://git.enterprise.invalid/acme/demo', false],
])('only offers issuer-appropriate token help on %s', (url, github) => {
  const site = new URL(String(url))
  dom.reconfigure({ url: site.href })
  const { container } = render(<AccessTokenSettings />)
  const docs = container.querySelector('a[href^="https://docs.github.com/authentication/"]')
  expect(Boolean(docs)).toBe(github)
  expect(container.textContent).toContain('Use only a token issued by ' + site.host)
  expect(container.textContent).toContain('Never paste a token from another host')
})
