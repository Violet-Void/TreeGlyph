import { liveFixture } from '../../e2e/live-fixture'
import { chromium, expect, test, type BrowserContext } from '@playwright/test'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import { selectors } from './selectors'
import { sleep } from './utils'

/**
 * Local builds always offer manual access and do not claim a working OAuth
 * registration unless the operator supplied an app and exchange endpoint.
 * Only tests the UI; never starts authorization or exchanges credentials.
 */
test.describe('feature: OAuth entry point (token-less)', () => {
  let context: BrowserContext
  let profileDir: string

  test.beforeAll(async () => {
    profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'treeglyph-oauth-'))
    const extensionPath = path.resolve(__dirname, '../..', 'dist/chrome-edge')
    context = await chromium.launchPersistentContext(profileDir, {
      headless: false,
      args: [
        `--no-sandbox`,
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
      ],
    })
  })

  test.afterAll(async () => {
    await context?.close()
    if (profileDir) fs.rmSync(profileDir, { recursive: true, force: true })
  })

  test('Settings offers manual access and only configured OAuth', async () => {
    const page = context.pages()[0] ?? (await context.newPage())
    await page.goto(`https://github.com/${liveFixture.slug}/tree/develop`)
    await sleep(3000)

    // Open TreeGlyph settings (float-mode: hover to reveal, then click).
    await page.locator('.treeglyph-toggle-show-button').hover()
    await sleep(400)
    await page.locator('.treeglyph-side-bar [aria-label="Settings"]').click()
    // Scope to the settings-bar title. A bare `.treeglyph-side-bar h2` is
    // ambiguous: in a token-less context an API failure (e.g. the runner's
    // anonymous rate-limit) makes TreeGlyph also render an "Access Denied" <h2>,
    // and this spec must pass regardless of that — covering OAuth is the
    // whole point of being token-less.
    await expect(page.locator(selectors.treeglyph.settings.title)).toBeVisible({ timeout: 10000 })

    await page.locator('#treeglyph-sidebar-settings summary').filter({hasText: 'Access token'}).click()
    // The configured entry point and manual fallback are in Access token.
    const oauthLink = page.getByRole('button', {name: 'Create with OAuth (recommended)'})
    if (process.env.TREEGLYPH_GITHUB_OAUTH_CLIENT_ID && process.env.TREEGLYPH_OAUTH_EXCHANGE_ORIGIN) {
      await expect(oauthLink).toBeVisible()
    } else {
      await expect(oauthLink).toHaveCount(0)
      await expect(page.getByText('Use a personal access token for this local build.')).toBeVisible()
    }

    // The manual-token fallback must coexist (some users / enterprises
    // can't use OAuth and paste a PAT instead).
    await expect(
      page.locator('.treeglyph-side-bar .access-token-input'),
      'manual token input coexists with OAuth',
    ).toBeVisible()
  })
})
