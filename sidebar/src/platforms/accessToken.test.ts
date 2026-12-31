import { afterEach, expect, it, vi } from 'vitest'
import { fetchWithAccessToken, isHeaderSafeToken } from './accessToken'
import { errors } from './errors'

afterEach(() => vi.unstubAllGlobals())

it('accepts opaque header-safe credentials without requiring a specific vendor prefix', () => {
  for (const token of ['github_pat_test', 'custom.v2:a~b+c/d=', 'Tést.42']) {
    expect(isHeaderSafeToken(token)).toBe(true)
  }
  for (const token of ['', 'a b', 'a\t', '\r\n', 'x\x00', 'x\x7f', 'a\x85', 'x\u0100', 'x🌳']) {
    expect(isHeaderSafeToken(token)).toBe(false)
  }
})

it('rejects a malformed saved token without making any request', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  await expect(fetchWithAccessToken('https://host.invalid/api', 'bad🌳'))
    .rejects.toThrow(errors.BAD_CREDENTIALS)
  expect(request).not.toHaveBeenCalled()
})

it('recognizes secondary throttling but does not classify every forbidden response as a rate limit', async () => {
  const stub = (message: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(
    JSON.stringify({ message }), { status: 403, headers: { 'content-type': 'application/json' } },
  )))
  stub('You have exceeded a secondary rate limit.')
  await expect(fetchWithAccessToken('https://host.invalid/api')).rejects.toThrow(errors.API_RATE_LIMIT)
  stub('Resource not accessible by personal access token')
  await expect(fetchWithAccessToken('https://host.invalid/api')).rejects.toThrow(errors.FORBIDDEN)
})
