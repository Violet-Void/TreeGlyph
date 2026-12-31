// @vitest-environment-options {"url":"https://gitee.com/fixture/demo"}
import { afterEach, expect, it, vi } from 'vitest'
import { Gitee } from '.'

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
