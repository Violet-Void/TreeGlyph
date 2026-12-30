import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';
import type Browser from 'webextension-polyfill';

type ExtensionPage = typeof globalThis & { chrome: typeof Browser };

const bundle = path.resolve(__dirname, '../dist/chrome-edge');

test('global popup controls work on extension pages and Options previews the effective pack and size', async () => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: [
      '--disable-extensions-except=' + bundle,
      '--load-extension=' + bundle,
      '--disable-sync',
      '--disable-background-networking',
      '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND',
    ],
    viewport: { width: 900, height: 900 },
  });
  try {
    const worker =
      context.serviceWorkers()[0] ||
      (await context.waitForEvent('serviceworker'));
    const base = worker.url().split('/').slice(0, 3).join('/');
    const options = await context.newPage();
    await options.goto(base + '/options.html');
    // A normal tab has a predefined viewport. Ask Chrome to size its toolbar
    // popup from the extension content, as it does when clicking the icon.
    await options.bringToFront();
    await options.evaluate(() =>
      (globalThis as ExtensionPage).chrome.action.openPopup()
    );
    await expect
      .poll(() =>
        options.evaluate(() => {
          const view = (globalThis as ExtensionPage).chrome.extension.getViews({
            type: 'popup',
          })[0];
          return Boolean(
            view?.document.querySelector('[aria-label="Global defaults"]') &&
              view.innerWidth >= 320 &&
              view.innerHeight >= 300
          );
        })
      )
      .toBe(true);
    await options.evaluate(() =>
      (globalThis as ExtensionPage).chrome.extension
        .getViews({ type: 'popup' })[0]
        ?.close()
    );
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 352, height: 580 });
    // Opening the extension page in a temporary browser tab is deliberately
    // unsupported for site injection. Global controls must still be usable.
    await popup.goto(base + '/settings-popup.html');
    const defaults = popup.getByRole('group', {
      name: 'Global defaults',
      exact: true,
    });
    await expect(
      defaults.getByRole('checkbox', { name: 'Enable icons' })
    ).toBeVisible({ timeout: 5000 });
    await expect(
      popup.getByText('No site controls on this page', { exact: true })
    ).toBeVisible();
    await expect(
      popup.getByRole('button', { name: 'Grant Access' })
    ).toHaveCount(0);
    await expect(
      popup.getByRole('group', { name: /^Settings for / })
    ).toHaveCount(0);
    // A short popup has one scroll owner; a wheel gesture over its settings
    // must reach the footer, without switching the pointer to a second rail.
    await popup.setViewportSize({ width: 352, height: 300 });
    const footer = popup.getByRole('link', { name: 'Help and credits' });
    await expect(footer).not.toBeInViewport();
    await popup.mouse.move(120, 160);
    await popup.mouse.wheel(0, 1500);
    await expect(footer).toBeInViewport({ ratio: 1 });
    await popup.setViewportSize({ width: 352, height: 580 });
    const visibility = defaults.getByRole('checkbox', { name: 'Enable icons' });
    await expect(visibility).toBeChecked();
    await visibility.click();
    await expect(visibility).not.toBeChecked();
    await expect(
      options
        .getByRole('group', { name: 'Settings for github.com', exact: true })
        .getByRole('checkbox', { name: 'Enable icons' })
    ).not.toBeChecked();
    await visibility.click();
    await expect(visibility).toBeChecked();
    await expect(
      options
        .getByRole('group', { name: 'Settings for github.com', exact: true })
        .getByRole('checkbox', { name: 'Enable icons' })
    ).toBeChecked();
    const popupPack = defaults.getByRole('combobox', { name: 'Icon Pack' });
    await popupPack.click();
    await popup
      .getByRole('option', { name: 'Angular Ngrx', exact: true })
      .click();
    await expect(popupPack).toHaveText('Angular Ngrx');
    await expect
      .poll(() =>
        popupPack.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const box = el.getBoundingClientRect();
          const end = range.getBoundingClientRect().right;
          return Math.ceil(
            end -
              (box.right - Number.parseFloat(getComputedStyle(el).paddingRight))
          );
        })
      )
      .toBeLessThanOrEqual(1);
    await popupPack.click();
    await popup.getByRole('option', { name: 'Vue', exact: true }).click();
    await defaults.getByRole('combobox', { name: 'Icon Size' }).click();
    await popup
      .getByRole('option', { name: 'Extra Large', exact: true })
      .click();
    const global = options.getByRole('group', {
      name: 'Global defaults',
      exact: true,
    });
    const github = options.getByRole('group', {
      name: 'Settings for github.com',
      exact: true,
    });
    await expect(
      global.getByRole('combobox', { name: 'Icon Pack' })
    ).toHaveText('Vue');
    await expect(
      github.getByRole('combobox', { name: 'Icon Pack' })
    ).toHaveText('Vue');
    const sample = github.getByRole('img', { name: 'components icon' });
    await expect(sample).toHaveAttribute('src', /folder-vue\.svg$/);
    await expect(sample).toHaveCSS('width', '25px');
    await expect
      .poll(() =>
        sample.evaluate(
          (el: HTMLImageElement) => el.complete && el.naturalWidth > 0
        )
      )
      .toBe(true);
    await github.getByRole('combobox', { name: 'Icon Pack' }).click();
    await options.getByRole('option', { name: 'React', exact: true }).click();
    await expect(sample).toHaveAttribute(
      'src',
      /folder-react-components\.svg$/
    );
    await expect(
      global.getByRole('combobox', { name: 'Icon Pack' })
    ).toHaveText('Vue');
    await github
      .getByRole('button', { name: 'Use default for Icon Pack' })
      .click();
    await expect(sample).toHaveAttribute('src', /folder-vue\.svg$/);
    await popup
      .getByLabel('TreeGlyph appearance', { exact: true })
      .selectOption('light-paper');
    await expect(
      options.getByLabel('TreeGlyph appearance', { exact: true })
    ).toHaveValue('light-paper');
    await expect(options.locator('html')).toHaveAttribute(
      'data-treeglyph-scheme',
      'light-paper'
    );
    await popup.reload();
    await expect(
      defaults.getByRole('combobox', { name: 'Icon Size' })
    ).toHaveText('Extra Large');
    await expect(
      popup.getByLabel('TreeGlyph appearance', { exact: true })
    ).toHaveValue('light-paper');
  } finally {
    await context.close();
  }
});
