import { expect, test } from './fixtures'
import { testURL } from './testURL'

test.describe('in GitHub homepage', () => {
  test.beforeEach(async ({ extensionPage }) => {
    await extensionPage.goto(testURL`https://github.com`)
  })

  test('should not render TreeGlyph', async ({ extensionPage }) => {
    await expect(
      extensionPage.locator('.treeglyph-side-bar .treeglyph-side-bar-body-wrapper'),
    ).not.toBeVisible({ timeout: 2000 })
  })
})
