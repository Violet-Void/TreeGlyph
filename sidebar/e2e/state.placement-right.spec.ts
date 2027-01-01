import { liveFixture } from '../../e2e/live-fixture'
import { expect, test } from './fixtures'
import { selectors } from './selectors'
import { testURL } from './testURL'

// TreeGlyph docks on the right by default. That side has its own CSS branch: the resize handle
// moves to the inner edge and, in persistent mode, the body is indented with
// `margin-right` instead of `margin-left` (DOMHelper.reservePinnedSpace → the
// `html[data-with-treeglyph-spacing='right']` rule). Nothing in the suite
// exercised the right side before, so a regression there (e.g. a left-only
// margin rule, or `reservePinnedSpace` ignoring placement) was invisible.
//
// We force config via TreeGlyph's URL-config channel (`?treeglyph-config-<key>=<json>`),
// which overrides stored config for this load only and — crucially — disables
// persistence, so the shared profile is never polluted. No sign-in needed.
//
// `intelligentToggle=true` pins a saved-expanded state so the bar is expanded
// regardless of auto-expand's page heuristics: on a signed-in profile GitHub
// shows its OWN native file tree on the repo page, which would make auto-expand
// (`intelligentToggle=null`) keep TreeGlyph collapsed. Pinning expanded keeps this
// test about the RIGHT placement CSS + right-margin indent, not about
// native-tree detection (covered elsewhere).
test.describe('state: right-side dock placement', () => {
  test('docks on the right and indents the body with right margin', async ({ extensionPage }) => {
    // This is the ordinary wide, space-reserving case, independent of any
    // panel width or experimental column setting saved in the test profile.
    await extensionPage.setViewportSize({ width: 1440, height: 900 })
    await extensionPage.goto(
      testURL`https://github.com/${liveFixture.slug}/tree/develop?treeglyph-config-sideBarWidth=260&treeglyph-config-useNativeCodeColumn=false&treeglyph-config-sidebarPlacement=%22right%22&treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=true`,
    )

    const rightWrapper = extensionPage.locator(selectors.treeglyph.bodyWrapperPlacementRight)
    await expect(rightWrapper).toBeAttached({ timeout: 15000 })
    // It must not have landed on the left.
    await expect(extensionPage.locator(selectors.treeglyph.bodyWrapperPlacementLeft)).toHaveCount(0)

    // Persistent + auto-expand on a code page expands; the wrapper should be
    // visible, not collapsed.
    await expect(rightWrapper).not.toHaveClass(/collapsed/, { timeout: 10000 })

    // The right-side body indent: <html data-with-treeglyph-spacing="right">,
    // which the stylesheet turns into `margin-right: var(--treeglyph-width)`.
    await expect
      .poll(
        () =>
          extensionPage.evaluate(() =>
            document.documentElement.getAttribute('data-with-treeglyph-spacing'),
          ),
        { timeout: 10000 },
      )
      .toBe('right')
  })
})
