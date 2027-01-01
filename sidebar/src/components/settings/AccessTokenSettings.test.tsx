import { cleanup, fireEvent, render } from '@testing-library/react'
import React from 'react'
import { vi } from 'vitest'
import { AccessTokenSettings } from './AccessTokenSettings'
import { SettingsBarContent } from './SettingsBar'

const sidebar = vi.hoisted(() => ({ value: 'idle' }))
vi.mock('containers/Theme', () => ({ useAppearance: () => 'dark' }))
vi.mock('./SiteIconSettings', () => ({ SiteIconSettings: () => null }))
vi.mock('platforms/GitHub', () => ({ GitHub: {} }))

vi.mock('containers/ConfigsContext', () => ({
  useConfigs: () => ({ value: {}, onChange: vi.fn() }),
}))
vi.mock('containers/SideBarState', () => ({ SideBarStateContext: {} }))
vi.mock('platforms', () => ({ platform: { isEnterprise: () => false } }))
vi.mock('platforms/Gitea', () => ({ Gitea: {} }))
vi.mock('platforms/Gitee', () => ({ Gitee: {} }))
vi.mock('utils/hooks/useLoadedContext', () => ({ useLoadedContext: () => sidebar }))
vi.mock('utils/oauthFlow', () => ({ oauthConfigured: () => false, beginOAuth: vi.fn() }))

const initial = location.href
const dom = (
  globalThis as typeof globalThis & { jsdom: { reconfigure(options: { url: string }): void } }
).jsdom
afterEach(() => {
  cleanup()
  sidebar.value = 'idle'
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

// Drive only the progress state; no credentials, provider or network.
function renderTokenDisclosure() {
  const close = vi.fn()
  const settings = () => <SettingsBarContent toggleShow={close} />
  const { getByText, rerender } = render(settings())
  const summary = getByText('Access token', { exact: true }).closest('summary')!
  return {
    disclosure: summary.parentElement as HTMLDetailsElement,
    summary,
    getByText,
    refresh: () => rerender(settings()),
  }
}

it('reveals progress when settings opens mid-exchange and leaves the result visible', () => {
  sidebar.value = 'getting-access-token'
  const { disclosure, getByText, refresh } = renderTokenDisclosure()
  expect(disclosure.contains(getByText('Getting access token'))).toBe(true)
  expect(disclosure.open).toBe(true)
  sidebar.value = 'after-getting-access-token'
  refresh()
  expect(disclosure.open).toBe(true)
})

it('reveals a newly started exchange without overriding later manual toggles', () => {
  const { disclosure, summary, refresh } = renderTokenDisclosure()
  expect(disclosure.open).toBe(false)
  sidebar.value = 'getting-access-token'
  refresh()
  expect(disclosure.open).toBe(true)
  fireEvent.click(summary)
  refresh()
  expect(disclosure.open).toBe(false)
})
