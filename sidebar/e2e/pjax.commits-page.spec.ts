import { liveFixture } from '../../e2e/live-fixture'
import { expect, test } from './fixtures'
import { selectors } from './selectors'
import { testURL } from './testURL'
import { sleep, waitForRedirect } from './utils'

test.describe('in TreeGlyph commits page', () => {
  test.beforeEach(async ({ extensionPage }) => {
    await extensionPage.goto(testURL`https://github.com/${liveFixture.slug}/commits/develop`)
  })

  test('should not break go back in history', async ({ extensionPage }) => {
    for (let i = 0; i < 3; i++) {
      const commitLinks = await extensionPage.locator(selectors.github.commitLinks).all()
      if (commitLinks.length < 2) throw new Error(`No enough commits`)

      await commitLinks[i].click()
      await waitForRedirect(extensionPage)
      await expect(extensionPage.locator(selectors.github.commitPage).first()).toBeVisible({
        timeout: 5000,
      })
      await sleep(1000)

      await extensionPage.goBack()
      await sleep(1000)
      // The selector for commit page should not be visible
      await expect(extensionPage.locator(selectors.github.commitPage)).not.toBeVisible({
        timeout: 2000,
      })
    }
  })
})
