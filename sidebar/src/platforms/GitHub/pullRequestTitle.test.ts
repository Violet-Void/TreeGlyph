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
