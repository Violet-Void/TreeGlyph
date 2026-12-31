import { afterEach, expect, it, vi } from 'vitest'
import { GitHub } from '.'

// Exercise the real platform route, both PR loaders, commit loader, pagination
// and fetch wrapper. No sidebar UI hooks or browser extension API are needed.
vi.mock('platforms', () => import('../errors'))
vi.mock('containers/ConfigsContext', () => ({}))
vi.mock('utils/config/helper', () => ({ configRef: {} }))
vi.mock('./hooks/useEnterpriseStatBarStyleFix', () => ({}))
vi.mock('./hooks/useGitHubAttachCopySnippetButton', () => ({}))
vi.mock('./hooks/useGitHubCodeFold', () => ({}))
vi.mock('./hooks/useGitHubReviewStatus', () => ({}))

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.replaceChildren()
  history.replaceState(null, '', '/acme/demo')
})

for (const kind of ['link-paginated PR', 'count-paginated PR', 'link-paginated commit'] as const) {
  it.each([false, true])(`${kind}: dispatches page two only while its credential generation is active (retired=%s)`, async retired => {
    const isCommit = kind === 'link-paginated commit'
    const fast = kind === 'count-paginated PR'
    if (fast) {
      document.body.innerHTML = '<div id="diffstat"><b class="color-fg-success"></b><b class="color-fg-danger"></b></div><b id="files_tab_counter"></b>'
      document.querySelectorAll('b').forEach((element, i) => { element.innerText = ['12000', '1', '101'][i] })
    }
    history.replaceState(null, '', '/acme/demo/' + (isCommit ? 'commit/' + 'a'.repeat(40) : 'pull/1/files'))
    let started!: () => void
    let release!: () => void
    const firstPage = new Promise<void>(resolve => { started = resolve })
    const hold = new Promise<void>(resolve => { release = resolve })
    const pages: number[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
      const url = new URL(input)
      expect(url.origin).toBe('https://api.github.com')
      expect(new Headers(init?.headers).get('authorization')).toBe('token fixture-only')
      if (url.pathname.endsWith('/comments')) return Response.json([])
      const page = Number(url.searchParams.get('page'))
      pages.push(page)
      if (page === 1) { started(); await hold }
      const headers = new Headers()
      if (page === 1 && !fast) {
        url.searchParams.set('page', '2')
        headers.set('link', `<${url}>; rel="next", <${url}>; rel="last"`)
      }
      return Response.json(isCommit ? { files: [] } : [], { headers })
    }))

    const controller = new AbortController()
    const result = GitHub.getTreeData(
      { userName: 'acme', repoName: 'demo', branchName: 'main' }, '/', true, 'fixture-only', controller.signal,
    ).then(() => 'complete', (err: Error) => err.name)
    await Promise.race([firstPage, result.then(state => { throw new Error('Missing page one: ' + state) })])
    if (retired) controller.abort()
    release()
    const outcome = await result
    expect(pages).toEqual(retired ? [1] : [1, 2])
    expect(outcome).toBe(retired ? 'AbortError' : 'complete')
  })
}

it('returns a rejected promise without fetching when its signal is already aborted', async () => {
  const controller = new AbortController()
  controller.abort()
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const result = GitHub.getTreeData(
    { userName: 'acme', repoName: 'demo', branchName: 'main' }, '/', true, 'fixture-only', controller.signal,
  )
  await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  expect(fetch).not.toHaveBeenCalled()
})
