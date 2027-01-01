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

function delayedRead() {
  let finish!: (values: Record<string, unknown>) => void
  let fail!: (cause: Error) => void
  const promise = new Promise<Record<string, unknown>>((resolve, reject) => {
    finish = resolve
    fail = reject
  })
  return { promise, finish, fail }
}

beforeEach(() => {
  vi.resetAllMocks()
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

it('recovers a change racing a failed read without exposing partial settings as defaults', async () => {
  const initial = delayedRead()
  const recovery = delayedRead()
  get.mockReturnValueOnce(initial.promise).mockReturnValueOnce(recovery.promise)
  render(<SiteIconSettings material />)
  const changed = onChanged.addListener.mock.calls[0][0]
  await act(async () => {
    changed({ 'github.com:iconSize': { newValue: 'xl' } }, 'sync')
    initial.fail(new Error('initial read unavailable'))
  })
  // One full recovery read, not a snapshot made from the iconSize event alone.
  expect(get).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('combobox')).toBeNull()
  await act(async () => {
    changed({ 'github.com:iconPack': {} }, 'sync')
    changed({ 'default:iconPack': { newValue: 'vue' } }, 'sync')
    recovery.finish({
      'github.com:iconSize': 'xl',
      'github.com:iconPack': 'angular',
      'default:extEnabled': false,
    })
  })
  expect((screen.getByRole('combobox', { name: 'Icon size' }) as HTMLSelectElement).value).toBe(
    'xl',
  )
  const pack = screen.getByRole('combobox', { name: 'Material pack' }) as HTMLSelectElement
  expect(pack.value).toBe('inherit')
  expect(pack.disabled).toBe(true)
  act(() => changed({ 'default:extEnabled': { newValue: true } }, 'sync'))
  expect(pack.disabled).toBe(false)
  expect(screen.getByText(/^Global: Vue/)).toBeTruthy()
  expect(get).toHaveBeenCalledTimes(2)
  expect(set).not.toHaveBeenCalled()
  expect(remove).not.toHaveBeenCalled()
})

it('stops rereading on persistent failure and ignores a pending recovery after unmount', async () => {
  const initial = delayedRead()
  const recovery = delayedRead()
  get
    .mockReturnValueOnce(initial.promise)
    .mockRejectedValueOnce(new Error('still unavailable'))
    .mockReturnValueOnce(recovery.promise)
  const { unmount } = render(<SiteIconSettings material />)
  const changed = onChanged.addListener.mock.calls[0][0]
  const update = () => changed({ 'github.com:iconSize': { newValue: 'sm' } }, 'sync')
  await act(async () => {
    update()
    update()
    initial.fail(new Error('initial read unavailable'))
  })
  expect(get).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('button', { name: 'Retry loading icon settings' })).toBeTruthy()
  expect(screen.queryByRole('combobox')).toBeNull()
  act(update)
  expect(get).toHaveBeenCalledTimes(3)
  act(update) // races the new read
  unmount()
  await act(async () => recovery.fail(new Error('too late')))
  update()
  expect(get).toHaveBeenCalledTimes(3)
  expect(onChanged.removeListener).toHaveBeenCalledWith(changed)
})

it('uses packaged icon data for Safari and ignores an obsolete pack response', async () => {
  get.mockResolvedValueOnce({})
  let finishReact!: (value: string) => void
  const send = vi.fn(({ iconName }: { iconName: string }) =>
    iconName === 'folder-react-components.svg'
      ? new Promise<string>(resolve => {
          finishReact = resolve
        })
      : Promise.resolve('data:image/svg+xml,' + iconName),
  )
  vi.stubGlobal('browser', {
    storage: { sync: { get, set, remove }, onChanged },
    runtime: {
      getURL: (file: string) => 'safari-web-extension://fixture/' + file,
      sendMessage: send,
    },
  })
  render(<SiteIconSettings material />)
  const preview = await screen.findByRole('group', { name: 'Standard Material pack preview' })
  expect(send).toHaveBeenCalledWith({
    cmd: 'getIconDataUrl',
    iconName: 'folder-react-components.svg',
  })
  expect(preview.querySelector('img[src^="safari-web-extension:"]')).toBeNull()
  await act(async () =>
    onChanged.addListener.mock.calls[0][0]({ 'github.com:iconPack': { newValue: 'vue' } }, 'sync'),
  )
  expect(screen.getByAltText('components icon').getAttribute('src')).toBe(
    'data:image/svg+xml,folder-vue.svg',
  )
  await act(async () => finishReact('data:image/svg+xml,folder-react-components.svg'))
  expect(screen.getByAltText('components icon').getAttribute('src')).toBe(
    'data:image/svg+xml,folder-vue.svg',
  )
})

it('keeps preferences usable when a bundled Safari preview is unavailable', async () => {
  get.mockResolvedValueOnce({ 'github.com:iconPack': 'roblox' })
  vi.stubGlobal('browser', {
    storage: { sync: { get, set, remove }, onChanged },
    runtime: {
      getURL: (file: string) => 'safari-web-extension://fixture/' + file,
      sendMessage: () => Promise.reject(new Error('asset unavailable')),
    },
  })
  render(<SiteIconSettings material />)
  await screen.findByRole('img', { name: 'default.project.json icon preview unavailable' })
  expect((screen.getByRole('combobox', { name: 'Material pack' }) as HTMLSelectElement).value).toBe(
    'roblox',
  )
  expect(screen.queryByAltText('default.project.json icon')).toBeNull()
})
