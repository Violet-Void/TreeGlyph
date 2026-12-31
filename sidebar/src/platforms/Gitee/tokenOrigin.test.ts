// @vitest-environment-options {"url":"https://gitee.com/fixture/demo"}
import { afterEach, expect, it, vi } from 'vitest'
import { Gitee } from '.'
import { errors } from '../errors'

// No host-page state or rerouting hooks are needed by the real repository
// tree loader. Keep this adapter test independent of DOM platform selection.
vi.mock('platforms', () => import('../errors'))
vi.mock('utils/hooks/useFastRedirect', () => ({}))
vi.mock('utils/hooks/useProgressBar', () => ({}))
vi.mock('./DOMHelper', () => ({}))
afterEach(() => vi.unstubAllGlobals())

it('uses the saved token for a same-origin Gitee tree instead of blaming it for an anonymous 401', async () => {
  expect(window.location.origin).toBe('https://gitee.com')
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const expected = url === 'https://gitee.com/api/v5/repos/fixture/demo/git/trees/main?recursive=1' &&
      new Headers(init?.headers).get('authorization') === 'token fixture-only'
    return Response.json(expected ? { tree: [] } : {}, { status: expected ? 200 : 401 })
  })
  vi.stubGlobal('fetch', fetch)
  const meta = { userName: 'fixture', repoName: 'demo', branchName: 'main' }
  await expect(Gitee.getTreeData(meta, '/', true, 'fixture-only')).resolves.toMatchObject({
    root: { contents: [] },
  })
  expect(fetch).toHaveBeenCalledTimes(1)
})

it.each([
  ['malformed JSON', () => new Response('{', { headers: { 'content-type': 'application/json' } }), errors.INVALID_RESPONSE],
  ['interrupted body', () => new Response(new ReadableStream({
    start(controller) { controller.error(new TypeError('Fixture connection lost')) },
  }), { headers: { 'content-type': 'application/json' } }), errors.CONNECTION_BLOCKED],
  ['non-JSON response', () => new Response('<p>Proxy response</p>', { headers: { 'content-type': 'text/html' } }), errors.INVALID_RESPONSE],
] as const)('keeps recovery available for a Gitee 200 with %s', async (_, response, expected) => {
  vi.stubGlobal('fetch', vi.fn(async () => response()))
  const meta = { userName: 'fixture', repoName: 'demo', branchName: 'main' }
  await expect(Gitee.getTreeData(meta, '/', true, 'fixture-only')).rejects.toThrow(expected)
})

it.each([
  [500, {}, errors.SERVER_FAULT],
  [409, { message: 'Git Repository is empty.' }, errors.EMPTY_PROJECT],
  [451, { message: 'Repository access blocked' }, errors.BLOCKED_PROJECT],
  [400, { message: 'Only signed in user is allowed to call APIs.' }, errors.BAD_CREDENTIALS],
  [422, { message: 'Unrecognized fixture response' }, errors.INVALID_RESPONSE],
] as const)('retains the Gitee API failure category for HTTP %s', async (status, body, expected) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(body, { status })))
  const meta = { userName: 'fixture', repoName: 'demo', branchName: 'main' }
  await expect(Gitee.getTreeData(meta, '/', true, 'fixture-only')).rejects.toThrow(expected)
})
