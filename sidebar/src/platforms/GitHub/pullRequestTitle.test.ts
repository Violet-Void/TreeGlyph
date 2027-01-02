import { afterEach, expect, it, vi } from 'vitest'
import { getIssueTitle, getPullRequestDisplayTitle } from './DOMHelper'

vi.mock('platforms', () => ({ platformName: 'GitHub' }))
afterEach(() => document.body.replaceChildren())

it.each([
  '<div data-component="TitleArea"><h1 data-component="PH_Title"><bdi class="markdown-title">Revisit <code>#12</code></bdi> #42</h1></div>',
  '<h1 class="gh-header-title"><bdi class="js-issue-title">Revisit <code>#12</code></bdi> #42</h1>',
  '<h1 class="gh-header-title">Revisit #12</h1>',
])('keeps the complete title, including its own issue reference (layout %#)', markup => {
  document.body.innerHTML = markup
  expect(getPullRequestDisplayTitle()).toBe('Revisit #12')
})

it('does not use an unrelated title or the text of an unfamiliar, mixed heading', () => {
  document.body.innerHTML = '<div class="markdown-title">Comment</div><h1 class="gh-header-title"><span>Unknown</span><button>Copy</button></h1>'
  expect(getPullRequestDisplayTitle()).toBeUndefined()
})

it('separates the displayed title from the existing repository metadata key', () => {
  document.body.innerHTML = '<div data-component="TitleArea"><h2 data-component="PH_Title"><a>Fix layout</a><span>#7</span><button>Copy branch</button></h2><h1 data-component="Heading"><span data-component="Text">Fix layout</span><span class="sr-only"> - #7</span></h1></div>'
  expect(getPullRequestDisplayTitle()).toBe('Fix layout')
  expect(getIssueTitle()).toBe('Fix layout#7Copy branch')
})
