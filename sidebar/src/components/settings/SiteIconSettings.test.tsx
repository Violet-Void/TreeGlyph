import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import React from 'react'
import { vi } from 'vitest'
import { SiteIconSettings } from './SiteIconSettings'

vi.mock('@primer/react', () => ({ useTheme: () => ({ resolvedColorScheme: 'dark-void' }) }))

const original = location.href
const dom = (
  globalThis as typeof globalThis & { jsdom: { reconfigure(options: { url: string }): void } }
).jsdom
const get = vi.fn()
const set = vi.fn()
const remove = vi.fn()
const onChanged = { addListener: vi.fn(), removeListener: vi.fn() }

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('browser', {
    storage: { sync: { get, set, remove }, onChanged },
    runtime: { getURL: (path: string) => 'chrome-extension://fixture/' + path },
  })
})
afterEach(() => {
  cleanup()
  dom.reconfigure({ url: original })
  vi.unstubAllGlobals()
})

it('does not read or offer writes in the reserved global namespace', () => {
  dom.reconfigure({ url: 'https://default/tree/main' })
  render(<SiteIconSettings material />)
  expect(screen.queryByRole('combobox')).toBeNull()
  expect(get).not.toHaveBeenCalled()
  expect(screen.getByText(/global icon settings in Options/)).toBeTruthy()
})

it('retries a failed read without writing defaults and explains a disabled Material renderer', async () => {
  get
    .mockRejectedValueOnce(new Error('unavailable'))
    .mockResolvedValueOnce({ 'default:extEnabled': false })
  render(<SiteIconSettings material />)
  fireEvent.click(await screen.findByRole('button', { name: 'Retry loading icon settings' }))
  const size = (await screen.findByRole('combobox', { name: 'Icon size' })) as HTMLSelectElement
  expect(size.value).toBe('inherit')
  expect(
    (screen.getByRole('combobox', { name: 'Material pack' }) as HTMLSelectElement).disabled,
  ).toBe(true)
  expect(screen.getByText(/disabled for this site in Options/)).toBeTruthy()
  expect(screen.queryByRole('group', { name: 'Standard Material pack preview' })).toBeNull()
  expect(set).not.toHaveBeenCalled()
  expect(remove).not.toHaveBeenCalled()
})

it('preserves change events during initial load and ignores page-script select events', async () => {
  let finish!: (values: Record<string, unknown>) => void
  get.mockReturnValueOnce(
    new Promise(resolve => {
      finish = resolve
    }),
  )
  const { unmount } = render(<SiteIconSettings material />)
  const notify = onChanged.addListener.mock.calls[0][0]
  act(() => notify({ 'github.com:iconSize': {}, 'default:iconSize': { newValue: 'xl' } }, 'sync'))
  await act(async () =>
    finish({ 'github.com:iconSize': 'sm', 'default:iconSize': 'md', 'github.com:iconPack': '' }),
  )
  const size = screen.getByRole('combobox', { name: 'Icon size' }) as HTMLSelectElement
  expect(size.value).toBe('inherit')
  expect(screen.getByText('Global: Extra Large')).toBeTruthy()
  expect((screen.getByRole('combobox', { name: 'Material pack' }) as HTMLSelectElement).value).toBe(
    'base',
  )
  // An untrusted synthetic change is not a user choice on a host-owned page.
  fireEvent.change(size, { target: { value: 'lg' } })
  expect(set).not.toHaveBeenCalled()
  expect(remove).not.toHaveBeenCalled()
  unmount()
  expect(onChanged.removeListener).toHaveBeenCalledWith(notify)
})
