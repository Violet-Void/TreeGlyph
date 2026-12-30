import { liveFixture } from '../../e2e/live-fixture'
import type { Locator } from '@playwright/test'
import { expect, resolveProfilePath, test } from './fixtures'
import { testURL } from './testURL'

// Material mode reserves a dedicated image slot on every row and publishes the
// basename, type and expansion state that the companion resolves associations
// with. The companion owns that slot's src; without it TreeGlyph keeps its bundled
// VSCode icon in the slot. Compressed folder labels are pinned separately by
// utils/treeParser.test.ts and the VisibleNodesGenerator test — this fixture
// repository has no singleton folder chain.
test.describe('TreeGlyph sidebar icons', () => {
  test.skip(!resolveProfilePath(), 'File tree test requires a signed-in profile with API access')

  test('keeps the icon slot and row attributes in sync', async ({ extensionPage }) => {
    // Persistent + pinned expanded: float mode ignores intelligentToggle, so the
    // tree would stay behind a collapsed bar.
    await extensionPage.goto(
      testURL`https://github.com/${liveFixture.slug}/tree/develop?treeglyph-config-icons=%22material%22&treeglyph-config-sidebarToggleMode=%22persistent%22&treeglyph-config-intelligentToggle=true&treeglyph-config-deferToNativeFileTree=false`,
    )

    const allRows = extensionPage.locator('#treeglyph-root .node-item')
    await expect(allRows.first()).toBeVisible({ timeout: 20000 })

    // Script step (DOM tripwire): a user cannot read row attributes, so the
    // rendered rows are enumerated. Every row except a commit/submodule row must
    // publish the basename, the node type and the folder expansion state the
    // companion resolves variants from.
    const expectRowContract = async () => {
      const rowData = await allRows.evaluateAll(elements =>
        elements.map(element => ({
          title: element.getAttribute('title') ?? '',
          filename: element.getAttribute('data-treeglyph-material-filename') ?? '',
          type: element.getAttribute('data-treeglyph-material-type') ?? '',
          expanded: element.getAttribute('data-treeglyph-material-expanded') ?? '',
          // Commit rows open in a new tab and are excluded from Material mode.
          isCommit: element.getAttribute('target') === '_blank',
        })),
      )
      const materialRows = rowData.filter(row => !row.isCommit)
      expect(materialRows.length).toBeGreaterThan(0)
      for (const { title, filename, type, expanded } of materialRows) {
        expect(filename).toBe(title.split('/').pop())
        expect(filename).not.toBe('')
        expect(['tree', 'blob']).toContain(type)
        expect(['true', 'false']).toContain(expanded)
      }
    }
    await expectRowContract()

    // Both node kinds reach the slot, and the folder row drives the expansion
    // and icon-mode transitions below.
    const folderRow = extensionPage
      .locator('#treeglyph-root .node-item[data-treeglyph-material-type="tree"]')
      .first()
    const fileRow = extensionPage
      .locator('#treeglyph-root .node-item[data-treeglyph-material-type="blob"]')
      .first()
    await expect(folderRow).toBeVisible()
    await expect(fileRow).toBeVisible()
    // The blob row must reach the slot with its basename, not just the folder.
    await expect(fileRow).toHaveAttribute('data-treeglyph-material-filename', /^[^/]+$/)
    const folderPath = (await folderRow.getAttribute('title')) ?? ''
    const folderRowByPath = extensionPage
      .locator('#treeglyph-root')
      .getByTitle(folderPath, { exact: true })
    const iconSlot = (row: Locator) => row.locator('img[data-treeglyph-material-icon]')

    const expectLoaded = async (image: Locator) => {
      await expect(image).toBeVisible()
      // Script step (decode invariant): an assigned URL is not proof that the
      // browser decoded the image.
      await expect
        .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
        .toBe(true)
    }
    // The companion resolves its own open/closed variant from the published
    // attribute; that re-resolution is covered by the companion's test suite.
    // This spec asserts the slot TreeGlyph owns survives and stays decodable.
    const expectCompanionSlot = async (row: Locator) => {
      const image = iconSlot(row)
      await expect(image).toHaveAttribute('data-treeglyph-icons', 'icon', {
        timeout: 15000,
      })
      await expect(image).toHaveAttribute('src', /^chrome-extension:\/\//)
      await expect(image).not.toHaveAttribute('src', /\/icons\/vscode\//)
      // Decode check after the companion has replaced the bundled src, so a
      // broken companion icon fails instead of passing on TreeGlyph's fallback.
      await expectLoaded(image)
    }
    // The bundled fallback swaps to its `_opened` folder variant, which proves
    // the expansion state reached the icon.
    const expectBundledIcon = async (image: Locator, opened: boolean) => {
      await expectLoaded(image)
      await expect(image).toHaveAttribute('src', /\/icons\/vscode\//)
      if (opened) {
        await expect(image).toHaveAttribute('src', /_opened\.svg$/)
      } else {
        await expect(image).not.toHaveAttribute('src', /_opened\.svg$/)
      }
    }
    const expectMaterialRow = async (row: Locator) => {
      return expectCompanionSlot(row)
    }

    await expectMaterialRow(folderRow)
    await expectMaterialRow(fileRow)

    // Opening a folder updates the published expansion state on the same row and
    // the icon follows it; the newly revealed rows must keep the same contract.
    await expect(folderRow).toHaveAttribute('data-treeglyph-material-expanded', 'false')
    await folderRow.click()
    await expect(folderRow).toHaveAttribute('data-treeglyph-material-expanded', 'true')
    await expectMaterialRow(folderRow)
    await expectRowContract()

    // Switching icon modes in settings drops the contract and switches the image
    // back to the bundled icon, then restores both on returning to Material.
    // The pinned sidebar is already open; its reveal handle is off-screen.
    const treeglyph = extensionPage.locator('#treeglyph-root')
    const settingsButton = treeglyph.getByRole('button', { name: 'Settings', exact: true })
    const closeSettingsButton = treeglyph.getByRole('button', { name: 'Close settings', exact: true })
    await settingsButton.click()
    const iconsSelect = treeglyph.getByLabel('File icons', { exact: true })
    await iconsSelect.selectOption('rich')
    await closeSettingsButton.click()

    await expect(
      extensionPage.locator(
        '#treeglyph-root .node-item[data-treeglyph-material-filename], #treeglyph-root .node-item[data-treeglyph-material-type], #treeglyph-root .node-item[data-treeglyph-material-expanded]',
      ),
    ).toHaveCount(0)
    await expect(
      extensionPage.locator('#treeglyph-root .node-item img[data-treeglyph-material-icon]'),
    ).toHaveCount(0)
    await expectBundledIcon(folderRowByPath.locator('img.node-item-icon'), true)

    await settingsButton.click()
    await iconsSelect.selectOption('material')
    await closeSettingsButton.click()

    await expect(folderRowByPath).toHaveAttribute('data-treeglyph-material-expanded', 'true')
    await expect(folderRowByPath).toHaveAttribute(
      'data-treeglyph-material-filename',
      folderPath.slice(folderPath.lastIndexOf('/') + 1),
    )
    await expectMaterialRow(folderRowByPath)
  })
})
