import { opaqueTone, readSurfacePixel } from '../../e2e/surface-color'
import { liveFixture } from '../../e2e/live-fixture'
import { expect, test } from './fixtures'
import { testURL } from './testURL'

// This optional fixture may already have an explicit appearance preference.
// Don't replace it in a real test profile. The offline suite exercises a clean
// install, real settings changes, persistence and live OS/media transitions.
test('mounts the selected TreeGlyph palette on the actual sidebar', async ({ extensionPage }) => {
  await extensionPage.goto(testURL`https://github.com/${liveFixture.slug}`)
  const root = extensionPage.locator('#treeglyph-root')
  await expect(root).toHaveAttribute('data-treeglyph-scheme', /^(dark|light)/)
  const scheme = await root.getAttribute('data-treeglyph-scheme')
  await expect(root).toHaveCSS('color-scheme', scheme?.startsWith('dark') ? 'dark' : 'light')
  const surface = root.locator('.treeglyph-side-bar-body')
  // An attribute alone isn't evidence that the actual surface was painted.
  expect(opaqueTone(await surface.evaluate(readSurfacePixel))).toBe(scheme?.startsWith('dark') ? 'dark' : 'light')
})
