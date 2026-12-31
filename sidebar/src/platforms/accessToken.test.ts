import { afterEach, expect, it, vi } from 'vitest'
import { fetchWithAccessToken, isHeaderSafeToken } from './accessToken'
import { getRepoMeta as getGiteaRepo } from './Gitea/API'
import { getRepoMeta as getGiteeRepo } from './Gitee/API'
import { errors } from './errors'

// These tests exercise the host adapters, not DOM-driven platform selection.
vi.mock('platforms', () => import('./errors'))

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

it.each([
  [{ documentation_url: 'https://developer.github.com/v3/#rate-limiting' }, errors.API_RATE_LIMIT],
  [{ message: 'Git Repository is empty.' }, errors.EMPTY_PROJECT],
] as const)('preserves a recognized 403 API response %j', async (body, expected) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(body, { status: 403 })))
  await expect(fetchWithAccessToken('https://host.invalid/api')).rejects.toThrow(expected)
})

it.each([
  ['Gitea', getGiteaRepo],
  ['Gitee', getGiteeRepo],
] as const)('%s preserves a blocked repository rather than reporting generic permission denial', async (_, getRepo) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ message: 'Repository access blocked' }, { status: 403 })))
  await expect(getRepo('fixture', 'repo')).rejects.toThrow(errors.BLOCKED_PROJECT)
})

it.each([
  ['missing type', () => new Response(new Uint8Array([123, 125])), errors.INVALID_RESPONSE],
  ['unexpected type', () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }), errors.INVALID_RESPONSE],
  ['broken JSON', () => new Response('{', { headers: { 'content-type': 'application/json' } }), errors.INVALID_RESPONSE],
  ['interrupted stream', () => new Response(new ReadableStream({
    start(controller) { controller.error(new TypeError('Fixture interruption')) },
  }), { headers: { 'content-type': 'application/json' } }), errors.CONNECTION_BLOCKED],
] as const)('Gitea classifies %s so the sidebar can recover', async (_, response, expected) => {
  vi.stubGlobal('fetch', vi.fn(async () => response()))
  await expect(getGiteaRepo('fixture', 'repo')).rejects.toThrow(expected)
})
