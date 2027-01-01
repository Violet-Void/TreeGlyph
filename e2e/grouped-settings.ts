import {
  expect,
  type ConsoleMessage,
  type Locator,
  type Page,
} from '@playwright/test';
import { readBorderContrast } from './surface-color';

// Exercise the sidebar's own gear, never the toolbar or the Options page.
export async function checkGroupedSettings(page: Page, panel: Locator) {
  const settings = panel.getByRole('region', { name: 'TreeGlyph settings' });
  for (const name of ['Appearance', 'File tree', 'Sidebar', 'Advanced']) {
    await expect(
      settings.getByRole('region', { name, exact: true })
    ).toBeVisible();
  }
  // Accessible text can still be clipped to a 1px screen-reader-only box.
  // These instructions must be readable without hovering, even on touch.
  for (const text of [
    'Hold this key while toggling a folder to include its descendants.',
    'Auto uses TreeGlyph on code pages and keeps GitHub’s PR tree by default. With the experimental file column, Auto opens TreeGlyph in a supported Files changed pane; other review pages use a manual drawer.',
  ]) {
    const hint = settings.getByText(text, { exact: true });
    await expect(hint).toBeVisible();
    await expect
      .poll(async () => (await hint.boundingBox())?.width ?? 0)
      .toBeGreaterThan(1);
  }
  const compact = settings.getByRole('switch', { name: 'Compact layout' });
  await expect(compact).not.toBeChecked();
  await compact.focus();
  await compact.press('Space');
  await expect(compact).toBeChecked();
  await expect(panel.locator('.node-item').first()).toHaveClass(/compact/);
  const review = settings
    .locator('summary')
    .filter({ hasText: 'PR review & shortcuts' });
  const shortcut = settings.getByLabel('Toggle sidebar shortcut', {
    exact: true,
  });
  await expect(shortcut).toBeHidden();
  await review.focus();
  await review.press('Enter');
  await expect(shortcut).toBeVisible();
  await shortcut.press('Control+Shift+KeyG');
  const recorded = await shortcut.inputValue();
  expect(recorded).not.toBe('');
  await settings.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    settings.getByRole('button', { name: 'Save', exact: true })
  ).toHaveCount(0);

  await expect(
    settings.getByRole('switch', { name: 'Show PR file comments' })
  ).toBeChecked();
  await review.press('Space');
  await expect(shortcut).toBeHidden();
  const token = settings.locator('summary').filter({ hasText: 'Access token' });
  await token.click();
  const manual = settings.getByLabel('Access token for github.com', {
    exact: true,
  });
  await expect(manual).toBeVisible();
  await expect(manual).toHaveAttribute('type', 'password');
  await expect(
    settings.getByText('Never paste a token from another host.', {
      exact: false,
    })
  ).toBeVisible();
  const tools = settings.locator('summary').filter({ hasText: 'GitHub tools' });
  await tools.click();
  await expect(
    settings.getByRole('switch', { name: 'Native PJAX mode' })
  ).toBeVisible();
  await expect(
    settings.getByRole('button', { name: 'Reload TreeGlyph' })
  ).toBeVisible();
  await expect(
    settings.getByRole('switch', { name: 'Auto expand' })
  ).toBeEnabled();
  await expect(
    settings.getByRole('radio', { name: 'Right', exact: true })
  ).toBeChecked();
  // Compare rendered dimensions: no horizontal scrolling when a disclosure is open.
  const scroller = settings.locator('.treeglyph-settings-bar-content');
  await expect
    .poll(() => scroller.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1);
  await tools.click();
  await token.click();
  await settings.getByRole('button', { name: 'Close settings' }).click();
  await panel.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(compact).toBeChecked();
  await expect(manual).toBeHidden();
  await review.click();
  await expect(shortcut).toHaveValue(recorded);
  // Return the shortcut to its initial value before testing the unmodified
  // collapse button label and keyboard shortcuts elsewhere in this scenario.
  await settings
    .locator('.settings-shortcut')
    .filter({ hasText: 'Toggle sidebar shortcut' })
    .getByRole('button', { name: 'Clear', exact: true })
    .click();
  await expect(shortcut).toHaveValue('');

  await review.click();
  const theme = settings.getByRole('combobox', { name: 'Theme', exact: true });
  await expect(theme.locator('option')).toHaveCount(6);
  await expect(
    settings.getByRole('combobox', { name: 'File icons' }).locator('option')
  ).toHaveCount(4);
  await expect(
    settings.getByRole('combobox', { name: 'Recursive toggle' })
  ).toHaveValue('shift');
  await expect(
    settings.getByRole('combobox', { name: 'Preferred tree' })
  ).toHaveValue('auto');
  await theme.selectOption('dark-void');
  await expect(page.locator('#treeglyph-root')).toHaveAttribute(
    'data-treeglyph-scheme',
    'dark-void'
  );
  await expect
    .poll(() => theme.evaluate(readBorderContrast))
    .toBeGreaterThanOrEqual(3);
  await theme.selectOption('light');
}

// Listen in the real mounted sidebar, including the unpinned mode where Primer
// used to warn about forwarding disabled/id to children of FormControl.
export async function checkFloatingSettingsConsole(page: Page, panel: Locator) {
  const diagnostics: string[] = [];
  const onConsole = (msg: ConsoleMessage) => {
    if (
      ['warning', 'error'].includes(msg.type()) &&
      msg.location().url.startsWith('chrome-extension://')
    ) {
      diagnostics.push(msg.text());
    }
  };
  const onPageError = (error: Error) => diagnostics.push(error.message);
  page.on('console', onConsole);
  page.on('pageerror', onPageError);
  try {
    await panel.getByRole('button', { name: 'Settings', exact: true }).click();
    const settings = panel.getByRole('region', { name: 'TreeGlyph settings' });
    await expect(settings).toBeVisible();
    await expect(
      settings.getByLabel('Auto expand', { exact: true })
    ).toBeDisabled();
    expect(diagnostics).toEqual([]);
    await expect(
      settings.getByLabel('Preferred tree', { exact: true })
    ).toBeDisabled();
    const shortcuts = settings
      .locator('summary')
      .filter({ hasText: 'PR review & shortcuts' });
    await shortcuts.click();
    await expect(
      settings.getByLabel('Toggle sidebar shortcut', { exact: true })
    ).toBeVisible();
    await panel.getByRole('button', { name: 'Close settings' }).click();
    expect(diagnostics).toEqual([]);
  } finally {
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
  }
}
