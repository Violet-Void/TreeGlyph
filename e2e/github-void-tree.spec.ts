import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';

const bundle = path.resolve('dist/chrome-edge/injected-styles.css');
const pane = '#repos-file-tree-sidebar #repos-file-tree';
const canvas = 'rgb(21, 16, 29)';

// Minimal native repository-tree DOM and Primer token consumers. No network or
// site-wide selectors: a second tree stands in for another GitHub view.
async function fixture(page: Page) {
  await page.setContent(`<!doctype html>
    <html data-color-mode="auto" data-dark-theme="dark"
      data-treeglyph-icons-provider="github" data-treeglyph-icons-status="active">
    <style>
      :root { --fgColor-default: #abc; --fgColor-accent: blue; --focus-outlineColor: blue;
        --control-transparent-bgColor-hover: #123; --control-transparent-bgColor-selected: #234; }
      [role="tree"] { color: var(--fgColor-default); }
      .PRIVATE_TreeView-item-container:hover { background:var(--control-transparent-bgColor-hover); }
      [aria-current="true"] > .PRIVATE_TreeView-item-container { background:var(--control-transparent-bgColor-selected); }
      [role="treeitem"]:focus-visible > .PRIVATE_TreeView-item-container { outline:2px solid var(--focus-outlineColor); }
    </style>
    <body><div id="repos-file-tree-sidebar"><div id="repos-file-tree"><ul role="tree">
      <li role="treeitem" tabindex="0" aria-expanded="true"><div class="PRIVATE_TreeView-item-container">src</div>
      <ul role="group"><li role="treeitem" tabindex="-1" aria-current="true"><div class="PRIVATE_TreeView-item-container">main.ts</div></li></ul></li>
    </ul></div></div><div id="diff"><ul role="tree"><li role="treeitem">Changed files</li></ul></div>
    <div id="treeglyph-root"><span class="node-item">TreeGlyph</span></div></body></html>`);
}

test('standard dark only: current, hover and keyboard focus use the native tree states', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await fixture(page);
  await page.addStyleTag({ path: bundle });
  const sidebar = page.locator(pane);
  const folder = sidebar.getByRole('treeitem').first();
  const row = folder.locator(':scope > div');
  const current = sidebar.locator('[aria-current=true] > div');
  await expect(sidebar).toHaveCSS('background-color', canvas);
  await expect(current).toHaveCSS('background-color', 'rgb(67, 48, 84)');
  await row.hover();
  await expect(row).toHaveCSS('background-color', 'rgb(46, 35, 60)');
  await page.keyboard.press('Tab');
  await expect(folder).toBeFocused();
  await expect(row).toHaveCSS('outline-color', 'rgb(187, 141, 242)');
  for (const other of ['#diff [role=tree]', '#treeglyph-root']) {
    await expect(page.locator(other)).not.toHaveCSS(
      'color',
      'rgb(231, 224, 239)'
    );
  }

  // Explicit GitHub dark wins even when the OS is light.
  await page
    .locator('html')
    .evaluate((el) => el.setAttribute('data-color-mode', 'dark'));
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(sidebar).toHaveCSS('background-color', canvas);
});

test('native palettes survive theme changes, opt-out, and other providers', async ({
  page,
}) => {
  await fixture(page);
  await page.addStyleTag({ path: bundle });
  const sidebar = page.locator(pane);
  const root = page.locator('html');
  const set = (key: string, value: string) =>
    root.evaluate((el, [k, v]) => el.setAttribute(k, v), [key, value]);
  const native = async () => {
    await expect(sidebar).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(sidebar.getByRole('tree')).toHaveCSS(
      'color',
      'rgb(170, 187, 204)'
    );
  };
  await page.emulateMedia({ colorScheme: 'light' });
  await native();
  await page.emulateMedia({ colorScheme: 'dark' });
  await set('data-color-mode', 'light');
  await native();
  await set('data-color-mode', 'dark');
  for (const theme of [
    'dark_high_contrast',
    'dark_dimmed',
    'dark_colorblind',
    'light',
  ]) {
    await set('data-dark-theme', theme);
    await native();
  }
  await set('data-dark-theme', 'dark');
  await page.emulateMedia({ contrast: 'more' });
  await native();
  await page.emulateMedia({
    contrast: 'no-preference',
    forcedColors: 'active',
  });
  // System colors are deliberately outside the theme contract.
  await expect(sidebar).not.toHaveCSS('background-color', canvas);
  await expect
    .poll(() =>
      sidebar.evaluate((el) =>
        getComputedStyle(el).getPropertyValue('--mie-void-canvas')
      )
    )
    .toBe('');
  await page.emulateMedia({ forcedColors: 'none' });
  await expect(sidebar).toHaveCSS('background-color', canvas);
  await set('data-treeglyph-icons-status', 'disabled');
  await native();
  await set('data-treeglyph-icons-status', 'active');
  await set('data-treeglyph-icons-provider', 'gitlab');
  await native();
});
