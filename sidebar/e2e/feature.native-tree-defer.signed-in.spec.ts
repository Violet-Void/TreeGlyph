import { liveFixture } from '../../e2e/live-fixture'
import { expect, resolveProfilePath, test } from './fixtures'
import { selectors } from './selectors'
import { testURL } from './testURL'

// Explicit native preference defers on code pages. The default auto preference
// opens our replacement on code pages and defers only to visible PR review trees.
test.describe('feature: defer to GitHub native file tree (signed-in)', () => {
  test.skip(!resolveProfilePath(), "GitHub's native file tree requires a signed-in profile")

  test('collapses when explicitly deferring; uses TreeGlyph by default', async ({
    extensionPage,
  }) => {
    // Wide enough that GitHub renders the code-view file tree (it hides below a
    // width breakpoint), same precondition as feature.auto-collapse-hint.
    await extensionPage.setViewportSize({ width: 1920, height: 1080 })

    const nativeTreeReallyShown = () =>
      extensionPage.evaluate(() => {
        const el = document.querySelector('#repos-file-tree')
        if (!el) return false
        const { width, height } = el.getBoundingClientRect()
        return width * height > 0
      })
    // Explicitly opt into the native tree: TreeGlyph defers to the
    // native tree, so the pinned bar stays collapsed.
    await extensionPage.goto(
      testURL`https://github.com/${liveFixture.slug}/blob/develop/README.md?treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=null&treeglyph-config-deferToNativeFileTree=true`,
    )
    const nativeShown = await expect
      .poll(nativeTreeReallyShown, { timeout: 15000 })
      .toBe(true)
      .then(() => true)
      .catch(() => false)
    test.skip(!nativeShown, 'GitHub native code-view file tree not shown (drift / narrow)')
    await expect(extensionPage.locator(selectors.treeglyph.collapsedBodyWrapper)).toBeAttached()

    // Force JSON null over any persisted profile preference to exercise default auto mode.
    await extensionPage.goto(
      testURL`https://github.com/${liveFixture.slug}/blob/develop/README.md?treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=null&treeglyph-config-deferToNativeFileTree=null`,
    )
    const panel = extensionPage.locator(selectors.treeglyph.bodyWrapper)
    await expect(panel).toBeVisible({ timeout: 15000 })
    await expect(panel).not.toHaveClass(/collapsed/)
  })
})
