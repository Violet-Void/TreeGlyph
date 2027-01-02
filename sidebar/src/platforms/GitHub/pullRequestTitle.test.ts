import { afterEach, expect, it, vi } from 'vitest'
import { getPullRequestTitle } from './DOMHelper'

vi.mock('platforms', () => ({ platformName: 'GitHub' }))
afterEach(() => document.body.replaceChildren())

it.each([
  '<div data-component="TitleArea"><h1 data-component="PH_Title"><bdi class="markdown-title">Revisit <code>#12</code></bdi> #42</h1></div>',
  '<h1 class="gh-header-title"><bdi class="js-issue-title">Revisit <code>#12</code></bdi> #42</h1>',
  '<h1 class="gh-header-title">Revisit #12</h1>',
])('keeps the complete title, including its own issue reference (layout %#)', markup => {
  document.body.innerHTML = markup
  expect(getPullRequestTitle()).toBe('Revisit #12')
})

it('does not use an unrelated title or the text of an unfamiliar, mixed heading', () => {
  document.body.innerHTML = '<div class="markdown-title">Comment</div><h1 class="gh-header-title"><span>Unknown</span><button>Copy</button></h1>'
  expect(getPullRequestTitle()).toBeUndefined()
})

it.each([
  ['<h1 class="gh-header-title"><bdi class="js-issue-title">Fix <code>#7</code></bdi> <span>#8</span></h1>', 'acme/demo', 'Fix #7'],
  ['<div data-component="TitleArea"><h1 data-component="Heading"><span data-component="Text">Fix #7</span><span class="sr-only"> - #8</span></h1></div>', 'ACME/DEMO', 'Fix #7'],
  ['<div data-component="TitleArea"><h2 data-component="PH_Title">Fix #7<span>#8</span></h2><h1 data-component="Heading"><span data-component="Text">Fix #7</span></h1></div>', 'acme/demo', 'Fix #7'],
  ['<h1 class="gh-header-title"><bdi class="js-issue-title">Fix #8</bdi><span>#7</span><button>#8</button></h1>', 'acme/demo', undefined],
  ['<h1 class="gh-header-title"><bdi class="js-issue-title">Fix #8</bdi><span>#8</span></h1>', 'other/demo', undefined],
  ['<h1 class="gh-header-title"><bdi class="js-issue-title">Fix #8</bdi><button>#8</button></h1>', 'acme/demo', undefined],
  ['<h1 class="gh-header-title"><bdi class="js-issue-title">Fix #8</bdi><!-- #8 --></h1>', 'acme/demo', undefined],
])('only trusts a provisional title corroborated by the target repository and a separate heading number (layout %#)', (header, slug, expected) => {
  document.body.innerHTML = `<meta name="octolytics-dimension-repository_nwo" content="${slug}">${header}`
  expect(getPullRequestTitle({ number: '8', repository: 'acme/demo' })).toBe(expected)
})

it('rejects a matching head tag when the visible repository still belongs to another page', () => {
  document.body.innerHTML = '<meta name="octolytics-dimension-repository_nwo" content="acme/demo"><h1 class="gh-header-title"><bdi class="js-issue-title">Old title</bdi><span>#8</span></h1>'
  expect(getPullRequestTitle({ number: '8', repository: 'acme/demo', bodyRepository: 'other/demo' })).toBeUndefined()
})

it.each([
  ['', undefined],
  ['<a id="conversation_tab" href="#review">Conversation</a>', undefined],
  ['<a href="/acme/demo/pull/8">Referenced PR</a>', undefined],
  ['<a id="files_tab" href="/acme/demo/pull/8/files">Files</a>', 'Target title'],
  ['<div class="repohead"><span itemprop="name"><a href="/acme/demo">demo</a></span></div>', 'Target title'],
])('requires repository-bound body evidence when switching repositories (layout %#)', (tab, expected) => {
  document.body.innerHTML = `<meta name="octolytics-dimension-repository_nwo" content="acme/demo"><h1 class="gh-header-title"><bdi class="js-issue-title">Target title</bdi><span>#8</span></h1>${tab}`
  expect(getPullRequestTitle({ number: '8', repository: 'acme/demo', requireBody: true })).toBe(expected)
})
