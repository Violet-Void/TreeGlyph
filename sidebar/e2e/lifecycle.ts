import { expect, type Page } from '@playwright/test'

/**
 * Lifecycle invariant helpers. Use these at every nav checkpoint so
 * the structural assumptions TreeGlyph depends on (single root, attached
 * to live document, no orphan with stale state) are continuously
 * verified — they're the failure mode that has slipped past every
 * other bug-catching channel.
 */

type TreeGlyphDomSnapshot = {
  rootCount: number
  sidebarMPCount: number
  logoMPCount: number
  sideBarCount: number
  rootConnected: boolean
  rootInBody: boolean
}

async function snapshot(page: Page): Promise<TreeGlyphDomSnapshot> {
  return page.evaluate(() => {
    const root = document.querySelector('#treeglyph-root')
    return {
      rootCount: document.querySelectorAll('#treeglyph-root').length,
      sidebarMPCount: document.querySelectorAll('#treeglyph-sidebar-mount-point').length,
      logoMPCount: document.querySelectorAll('#treeglyph-logo-mount-point').length,
      sideBarCount: document.querySelectorAll('.treeglyph-side-bar').length,
      rootConnected: root?.isConnected ?? false,
      rootInBody: !!document.body.querySelector('#treeglyph-root'),
    }
  })
}

/**
 * Structural invariants that should hold whenever the content script has
 * run, regardless of whether the SideBar is currently rendered.
 */
async function assertStructuralInvariants(page: Page, label: string) {
  const s = await snapshot(page)
  expect(s.rootCount, `[${label}] #treeglyph-root count`).toBe(1)
  expect(s.sidebarMPCount, `[${label}] sidebar-mount-point count`).toBe(1)
  // logo mount point is created lazily (only on settings open) — no assertion
  expect(s.rootConnected, `[${label}] #treeglyph-root.isConnected`).toBe(true)
  expect(s.rootInBody, `[${label}] #treeglyph-root under document.body`).toBe(true)
}

/**
 * Use on pages where TreeGlyph should be VISIBLE — i.e. the SideBar React
 * component is rendered. Distinct from structural presence: content.tsx
 * always inserts the mount-point divs into every github.com page,
 * RepoContextWrapper conditionally renders SideBar based on whether the
 * page is a recognised repo page.
 */
export async function assertTreeGlyphMounted(page: Page, label: string) {
  await assertStructuralInvariants(page, label)
  const s = await snapshot(page)
  expect(s.sideBarCount, `[${label}] .treeglyph-side-bar rendered`).toBeGreaterThanOrEqual(1)
}

/**
 * Use on pages where TreeGlyph should NOT be visible. Asserts the SideBar
 * isn't rendered; intentionally does NOT assert the structural mount
 * points are absent because the content script inserts them everywhere.
 */
export async function assertTreeGlyphAbsent(page: Page, label: string) {
  const s = await snapshot(page)
  expect(s.sideBarCount, `[${label}] .treeglyph-side-bar not rendered`).toBe(0)
}

/**
 * Stamp a JS reference to the current #treeglyph-root onto window so
 * later assertions can verify the same DOM object survives Turbo
 * body-swaps. Stamps via __treeglyphRootStamp.
 */
export async function stampRootIdentity(page: Page) {
  await page.evaluate(() => {
    const r = document.querySelector('#treeglyph-root')
    if (r) (window as unknown as { __treeglyphRootStamp: Element }).__treeglyphRootStamp = r
  })
}

/**
 * Verify the stamped root reference still equals the live root and
 * is still connected. Catches the bug class where Turbo swaps body,
 * a fresh #treeglyph-root is created in the new body, and the original
 * (the one any React/styled-components reference was bound to) is
 * left orphaned.
 */
export async function assertRootIdentityPreserved(page: Page, label: string) {
  const result = await page.evaluate(() => {
    const w = window as unknown as { __treeglyphRootStamp?: Element }
    const stamped = w.__treeglyphRootStamp
    const live = document.querySelector('#treeglyph-root')
    return {
      stampedExists: !!stamped,
      stampedConnected: stamped?.isConnected ?? false,
      sameAsLive: stamped === live,
      liveExists: !!live,
    }
  })
  expect(result.stampedExists, `[${label}] root was stamped`).toBe(true)
  expect(result.stampedConnected, `[${label}] stamped root still connected`).toBe(true)
  expect(result.sameAsLive, `[${label}] stamped is same as live #treeglyph-root`).toBe(true)
}

/**
 * Negative invariant: if a #treeglyph-root was stamped earlier, it must
 * still be the only one and must still be live. Catches the orphan
 * failure mode (e.g., the styled-components target left detached
 * after Turbo body swap).
 */
export async function assertNoOrphanRoot(page: Page, label: string) {
  const result = await page.evaluate(() => {
    const w = window as unknown as { __treeglyphRootStamp?: Element }
    const stamped = w.__treeglyphRootStamp
    const live = document.querySelector('#treeglyph-root')
    return {
      stampedConnected: stamped == null ? null : stamped.isConnected,
      sameAsLive: stamped == null ? null : stamped === live,
      liveCount: document.querySelectorAll('#treeglyph-root').length,
    }
  })
  expect(result.liveCount, `[${label}] live #treeglyph-root count`).toBeLessThanOrEqual(1)
  if (result.stampedConnected !== null) {
    expect(result.stampedConnected, `[${label}] stamped root not orphan`).toBe(true)
    expect(result.sameAsLive, `[${label}] stamped is the live root`).toBe(true)
  }
}
