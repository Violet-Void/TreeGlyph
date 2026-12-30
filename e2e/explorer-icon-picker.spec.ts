import path from 'node:path';
import { chromium, expect, type Page, test } from '@playwright/test';

type ExtensionWindow = typeof globalThis & {
  chrome: typeof import('webextension-polyfill');
};

async function launchPicker(
  page: Page,
  kind: 'file' | 'folder',
  name: string,
  keyboard = false
) {
  const form = page.getByRole('region', { name: 'GitHub icon picker' });
  await form.getByLabel('Item type').selectOption(kind);
  await form.getByLabel('Exact name').fill(name);
  const choose = form.getByRole('link', { name: 'Choose icon' });
  const [editor] = await Promise.all([
    page.context().waitForEvent('page', { timeout: 5000 }),
    keyboard ? choose.press('Enter') : choose.click(),
  ]);
  await editor.waitForLoadState();
  return editor;
}

async function cancelPicker(editor: Page, settings: Page) {
  const cancel = editor.getByRole('button', { name: 'Cancel' });
  await expect(cancel).toBeEnabled();
  // Cancel closes this popup during click dispatch. Chromium can acknowledge
  // the close before Playwright acknowledges the click; the settings tab must survive.
  await Promise.all([
    editor.waitForEvent('close', { timeout: 5000 }),
    cancel.click().catch((error: unknown) => {
      if (!(error instanceof Error) || !error.message.includes('has been closed') ||
          !editor.isClosed() || settings.isClosed()) throw error;
    }),
  ]);
  expect(settings.isClosed()).toBe(false);
}

async function openSettings(page: Page) {
  const configure = page.getByRole('button', {
    name: 'Configure icon bindings',
  });
  await page
    .locator('div')
    .filter({ has: page.getByText('github.com', { exact: true }) })
    .filter({ has: configure })
    .last()
    .getByRole('button', { name: 'Configure icon bindings' })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Domain: github.com')).toBeVisible();
  return dialog;
}

test('pick an icon from settings without adding controls to GitHub or changing unrelated bindings', async () => {
  const extension = path.resolve(__dirname, '../dist/chrome-edge');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: [
      '--disable-sync','--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND',
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
    ],
  });
  try {
    await context.route('https://github.com/**', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `
        <html data-color-mode="light"><body><div data-turbo-body></div>
        <div class="react-directory-filename-column">
          <svg class="octicon-file"></svg><div><a href="/acme/app/blob/main/settings.toml">settings.toml</a></div>
        </div>
        <ul role="tree"><li role="treeitem" tabindex="0">
          <div class="PRIVATE_TreeView-item-content">
            <svg class="octicon-file-directory-fill"></svg>
            <span class="PRIVATE_TreeView-item-content-text">scripts</span>
          </div>
        </li></ul></body></html>`,
      })
    );
    context.setDefaultTimeout(5000);
    const explorer = await context.newPage();
    await explorer.goto('https://github.com/acme/app/tree/main');
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent('serviceworker'));
    const options = await context.newPage();
    await options.goto(new URL('/options.html', worker.url()).href);
    await options.evaluate(() =>
      (globalThis as ExtensionWindow).chrome.storage.sync.set({
        'default:fileIconBindings': { notes: 'markdown' },
        'github.com:folderIconBindings': { assets: 'images' },
      })
    );
    const earlierConfig = await openSettings(options);
    const oldFolderSection = earlierConfig
      .getByRole('heading', { name: 'Folder Icon Bindings' })
      .locator('..');
    const oldFolderInput = oldFolderSection.getByRole('textbox', {
      name: 'Folder name',
    });
    await expect(oldFolderInput).toHaveValue('assets');
    const rows = explorer.locator('[data-treeglyph-icons-iconname]');
    await expect(rows).toHaveCount(2);
    const pickerPage = await context.newPage();
    await pickerPage.goto(options.url());
    const openEditor = (kind: 'file' | 'folder', name: string, keyboard = false) =>
      launchPicker(pickerPage, kind, name, keyboard);
    await expect(explorer.locator('.treeglyph-pick-binding')).toHaveCount(0);
    const pickIcon = async (editor: typeof options, icon: string) => {
      await editor.getByRole('searchbox', { name: 'Search icons' }).fill(icon);
      const choice = editor.getByRole('radio', { name: icon, exact: true });
      await choice.focus();
      await choice.press('Space');
      await expect(choice).toBeChecked();
    };
    await explorer.evaluate(() => {
      document.addEventListener(
        'contextmenu',
        (event) => {
          document.body.dataset.nativeMenu = String(!event.defaultPrevented);
        },
        { once: true }
      );
    });
    await explorer
      .getByRole('link', { name: 'settings.toml' })
      .click({ button: 'right' });
    await expect(explorer.locator('body')).toHaveAttribute(
      'data-native-menu',
      'true'
    );
    await explorer.keyboard.press('Escape');
    const f = await openEditor('file', 'settings.toml');
    await expect(
      f.getByRole('heading', { name: 'Choose file icon' })
    ).toBeVisible();
    await pickIcon(f, 'python');
    await cancelPicker(f, options);
    const read = () =>
      options.evaluate(() =>
        (globalThis as ExtensionWindow).chrome.storage.sync.get(null)
      );
    expect((await read())['github.com:fileIconBindings']).toBeUndefined();

    const saved = await openEditor('file', 'settings.toml');
    await pickIcon(saved, 'python');
    await saved.getByRole('button', { name: 'Save' }).click();
    await expect(saved.getByRole('status')).toContainText('Saved');
    // A concurrent edit of the same binding must not be overwritten.
    await explorer.reload();
    await expect(
      explorer.locator(
        '[data-treeglyph-icons-filename="settings.toml"]'
      )
    ).toHaveAttribute('data-treeglyph-icons-iconname', 'python.svg');
    const stale = await openEditor('file', 'settings.toml');
    await expect(
      stale.getByRole('region', { name: 'Selection preview' })
    ).toContainText('Selected: python');
    const settingsTab = await context.newPage();
    await settingsTab.goto(options.url());
    const laterConfig = await openSettings(settingsTab);
    const fileSection = laterConfig
      .getByRole('heading', { name: 'File Icon Bindings' })
      .locator('..');
    const settingsControls = fileSection
      .locator('div')
      .filter({ has: settingsTab.locator('input[value="settings.toml"]') })
      .filter({ has: settingsTab.getByRole('combobox', { name: 'Icon' }) })
      .last();
    await expect(
      settingsControls.getByRole('textbox', { name: 'File name or extension' })
    ).toHaveValue('settings.toml');
    await settingsControls.getByRole('combobox', { name: 'Icon' }).fill('rust');
    await settingsTab
      .getByRole('option')
      .filter({ hasText: /^rust$/ })
      .click();
    await expect
      .poll(async () => (await read())['github.com:fileIconBindings'])
      .toEqual({ notes: 'markdown', 'settings.toml': 'rust' });
    await pickIcon(stale, 'typescript');
    await stale.getByRole('button', { name: 'Save' }).click();
    await expect(stale.getByRole('alert')).toContainText(
      'changed in another window'
    );
    await cancelPicker(stale, options);

    const folder = await openEditor('folder', 'scripts', true);
    await pickIcon(folder, 'python');
    await folder.getByRole('button', { name: 'Save' }).click();
    await expect(folder.getByRole('status')).toContainText('Saved');
    expect(await read()).toMatchObject({
      'default:fileIconBindings': { notes: 'markdown' },
      'github.com:fileIconBindings': {
        notes: 'markdown',
        'settings.toml': 'rust',
      },
      'github.com:folderIconBindings': { assets: 'images', scripts: 'python' },
    });
    // The Settings editor was opened before the new folder mapping existed.
    // Renaming or deleting its own row must not erase the explorer's save.
    await oldFolderInput.fill('artwork');
    await expect
      .poll(async () => (await read())['github.com:folderIconBindings'])
      .toEqual({ artwork: 'images', scripts: 'python' });
    await oldFolderSection
      .getByRole('button', { name: 'Remove binding' })
      .click();
    await expect
      .poll(async () => (await read())['github.com:folderIconBindings'])
      .toEqual({ scripts: 'python' });
    await explorer.reload();
    await expect(
      explorer.locator(
        '[data-treeglyph-icons-filename="settings.toml"]'
      )
    ).toHaveAttribute('data-treeglyph-icons-iconname', 'rust.svg');
    await expect(
      explorer.locator('[data-treeglyph-icons-filename=scripts]')
    ).toHaveAttribute(
      'data-treeglyph-icons-iconname',
      'folder-python.svg'
    );
    // Editing a copied peer in the regular Settings editor makes this map
    // independent. Resetting settings.toml must now leave that edit alone.
    const noteControls = fileSection
      .locator('div')
      .filter({ has: settingsTab.locator('input[value="notes"]') })
      .filter({ has: settingsTab.getByRole('combobox', { name: 'Icon' }) })
      .last();
    await noteControls.getByRole('combobox', { name: 'Icon' }).fill('pdf');
    await settingsTab.getByRole('option').filter({ hasText: /^pdf$/ }).click();
    await expect
      .poll(async () => (await read())['github.com:fileIconBindings'])
      .toEqual({ notes: 'pdf', 'settings.toml': 'rust' });
    await options.evaluate(() =>
      (globalThis as ExtensionWindow).chrome.storage.sync.set({
        'default:fileIconBindings': {
          notes: 'markdown',
          'settings.toml': 'go',
        },
      })
    );
    const resetDraft = await openEditor('file', 'settings.toml');
    await resetDraft.getByRole('button', { name: 'Reset to default' }).click();
    await expect(resetDraft.getByRole('status')).toContainText('Save copies');
    await expect(
      resetDraft.getByRole('region', { name: 'Selection preview' })
    ).toContainText('Default: go');
    await cancelPicker(resetDraft, options);
    expect((await read())['github.com:fileIconBindings']).toEqual({
      notes: 'pdf',
      'settings.toml': 'rust',
    });
    const reset = await openEditor('file', 'settings.toml');
    await reset.getByRole('button', { name: 'Reset to default' }).click();
    await reset.getByRole('button', { name: 'Save' }).click();
    await expect(reset.getByRole('status')).toContainText('Saved');
    expect((await read())['github.com:fileIconBindings']).toEqual({
      notes: 'pdf',
      'settings.toml': 'go',
    });
    await explorer.reload();
    await expect(
      explorer.locator(
        '[data-treeglyph-icons-filename="settings.toml"]'
      )
    ).toHaveAttribute('data-treeglyph-icons-iconname', 'go.svg');
    await explorer.evaluate(() => {
      document.body.insertAdjacentHTML(
        'beforeend',
        `
        <div class="react-directory-filename-column"><svg class="octicon-file"></svg><a href="/other/app/blob/main/foreign">foreign</a></div>
        <div class="react-directory-filename-column"><svg class="octicon-file-submodule"></svg><a href="/acme/app/tree/main/vendor">vendor</a></div>
        <div class="react-directory-filename-column"><svg class="octicon-file-directory-fill"></svg><a href="/acme/app/tree/main/.github/workflows">workflows</a></div>`
      );
    });
    await expect(
      explorer.locator('[data-treeglyph-icons-filename=workflows]')
    ).toHaveCount(1);
    await expect(
      explorer.getByRole('button', { name: /^Choose icon/ })
    ).toHaveCount(0);
    await explorer.getByRole('link', { name: 'settings.toml' }).click();
    await expect(explorer).toHaveURL(
      'https://github.com/acme/app/blob/main/settings.toml'
    );
    await explorer.goto('https://github.com/acme/app/pull/42/files');
    await expect(rows).toHaveCount(2);
    await expect(
      explorer.getByRole('button', { name: /^Choose icon/ })
    ).toHaveCount(0);
  } finally {
    await context.close();
  }
});

async function openDeployFixture() {
  const extension = path.resolve(__dirname, '../dist/chrome-edge');
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args: [
      '--disable-sync','--disable-background-networking','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND',
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
    ],
  });
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent('serviceworker'));
  context.setDefaultTimeout(5000);
  await context.route('https://github.com/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `
        <html data-color-mode="light"><body><div data-turbo-body></div>
        <div class="react-directory-filename-column">
          <svg class="octicon-file"></svg>
          <div><a href="/acme/app/blob/main/deploy">deploy</a></div>
        </div>
        <div class="react-directory-filename-column">
          <svg class="octicon-file"></svg>
          <div><a href="/acme/app/blob/main/lint">lint</a></div>
        </div>
        <div class="react-directory-filename-column">
          <svg class="octicon-file-directory-fill"></svg>
          <div><a href="/acme/app/tree/main/.scripts">.scripts</a></div>
        </div></body></html>`,
    })
  );
  const explorer = await context.newPage();
  const options = await context.newPage();
  await options.goto(new URL('/options.html', worker.url()).href);
  const read = () =>
    options.evaluate(() =>
      (globalThis as ExtensionWindow).chrome.storage.sync.get(null)
    );
  const open = (kind: 'file' | 'folder' = 'file', name = 'deploy') =>
    launchPicker(options, kind, name);
  const display = (icon: string, file = 'deploy') =>
    expect(
      explorer.locator(`[data-treeglyph-icons-filename="${file}"]`)
    ).toHaveAttribute('data-treeglyph-icons-iconname', `${icon}.svg`);
  async function select(editor: typeof options, icon: string) {
    await editor.getByRole('searchbox', { name: 'Search icons' }).fill(icon);
    const choice = editor.getByRole('radio', { name: icon, exact: true });
    await choice.focus();
    await choice.press('Space');
    await expect(choice).toBeChecked();
  }
  async function save(editor: typeof options) {
    await editor.getByRole('button', { name: 'Save' }).click();
    await expect(editor.getByRole('status')).toContainText('Saved');
  }
  return { context, explorer, options, open, read, display, select, save };
}

async function visitDeployExplorer(explorer: Page) {
  await explorer.goto('https://github.com/acme/app/tree/main');
  // A fresh profile may still be loading managed bindings after navigation.
  // Wait for this document's real startup before timing picker interactions.
  const status = 'data-treeglyph-icons-status';
  const initialized = explorer.locator(
    `html[${status}]:not([${status}="loading"])`
  );
  await initialized.waitFor({
    state: 'attached',
    timeout: test.info().timeout,
  });
  expect(await initialized.getAttribute(status)).toBe('active');
}

test('resetting the only override restores live default inheritance', async () => {
  const { context, explorer, options, open, read, display, select, save } =
    await openDeployFixture();
  try {
    await options.evaluate(() =>
      (globalThis as ExtensionWindow).chrome.storage.sync.set({
        'default:fileIconBindings': { deploy: 'python' },
      })
    );
    await visitDeployExplorer(explorer);
    await display('python');
    const customize = await open();
    await select(customize, 'rust');
    await save(customize);
    await explorer.reload();
    await display('rust');
    // A default-only edit is not evidence that GitHub has other overrides.
    await options.evaluate(() =>
      (globalThis as ExtensionWindow).chrome.storage.sync.set({
        'default:fileIconBindings': { deploy: 'python', lint: 'go' },
      })
    );
    const reset = await open();
    await reset.getByRole('button', { name: 'Reset to default' }).click();
    await save(reset);
    expect((await read())['github.com:fileIconBindings']).toBeUndefined();
    await explorer.reload();
    await display('python');
    await display('go', 'lint');

    // Changing the global map later must still change this inherited icon.
    await options.evaluate(() =>
      (globalThis as ExtensionWindow).chrome.storage.sync.set({
        'default:fileIconBindings': { deploy: 'go' },
      })
    );
    await explorer.reload();
    await display('go');

    // An older extension build can change the map without updating provenance.
    // Previously saved provenance must not erase the new independent choice.
    const customizeAgain = await open();
    await select(customizeAgain, 'rust');
    await save(customizeAgain);
    await options.evaluate(() =>
      (globalThis as ExtensionWindow).chrome.storage.sync.set({
        'github.com:fileIconBindings': { deploy: 'rust', lint: 'python' },
      })
    );
    const preserveLegacyChange = await open();
    await preserveLegacyChange
      .getByRole('button', { name: 'Reset to default' })
      .click();
    await expect(preserveLegacyChange.getByRole('status')).toContainText(
      'Save copies'
    );
    await save(preserveLegacyChange);
    expect((await read())['github.com:fileIconBindings']).toEqual({
      deploy: 'go',
      lint: 'python',
    });
    await explorer.reload();
    await display('go');
    await display('python', 'lint');
  } finally {
    await context.close();
  }
});

test('reset all waits behind an in-flight picker write and does not resurrect cleared bindings', async () => {
  const { context, explorer, options, open, read, display, select, save } =
    await openDeployFixture();
  try {
    await options.evaluate(() =>
      (globalThis as ExtensionWindow).chrome.storage.sync.set({
        'default:fileIconBindings': { deploy: 'python', notes: 'markdown' },
        'github.com:folderIconBindings': { artwork: 'images' },
      })
    );
    await visitDeployExplorer(explorer);
    const initialEditor = await open();
    await select(initialEditor, 'rust');
    await save(initialEditor);
    await explorer.reload();
    await display('rust');
    const editor = await open();
    const fileKey = 'github.com:fileIconBindings';
    await editor.evaluate((key) => {
      const current = globalThis as ExtensionWindow & { releaseSave?(): void };
      const sync = current.chrome.storage.sync;
      const write = sync.set;
      sync.set = ((items, ...args) => {
        if (!Object.hasOwn(items, key))
          return Reflect.apply(write, sync, [items, ...args]);
        document.body.dataset.pickerSave = 'paused';
        return new Promise<void>((release) => {
          current.releaseSave = release;
        }).then(() => {
          sync.set = write;
          return Reflect.apply(write, sync, [items, ...args]);
        });
      }) as typeof write;
    }, fileKey);
    await options.evaluate((key) => {
      const lock = navigator.locks.request;
      navigator.locks.request = ((...args: unknown[]) => {
        if (args[0] === `treeglyph:${key}`)
          document.body.dataset.bindingReset = 'queued';
        return Reflect.apply(lock, navigator.locks, args);
      }) as typeof lock;
      // Negative control: detect an old, unlocked reset before letting the
      // blocked storage write through, so the old race is deterministic.
      const sync = (globalThis as ExtensionWindow).chrome.storage.sync;
      const remove = sync.remove;
      sync.remove = ((keys, ...args) => {
        if (keys === key || (Array.isArray(keys) && keys.includes(key)))
          document.body.dataset.bindingReset ??= 'unlocked';
        return Reflect.apply(remove, sync, [keys, ...args]);
      }) as typeof remove;
    }, fileKey);
    await select(editor, 'go');
    await editor.getByRole('button', { name: 'Save' }).click();
    await expect(editor.locator('body')).toHaveAttribute(
      'data-picker-save',
      'paused'
    );
    const hasLock = (state: 'held' | 'pending') =>
      options.evaluate(
        async ({ key, state }) =>
          Boolean(
            (await navigator.locks.query())[state]?.some(
              ({ name }) => name === `treeglyph:${key}`
            )
          ),
        { key: fileKey, state }
      );
    await expect.poll(() => hasLock('held')).toBe(true);

    await options.getByRole('button', { name: 'Reset all' }).click();
    await options
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirm' })
      .click();
    await expect(options.locator('body')).toHaveAttribute(
      'data-binding-reset',
      /^(queued|unlocked)$/
    );
    if (
      (await options.locator('body').getAttribute('data-binding-reset')) ===
      'unlocked'
    ) {
      // The removal of the folder map proves the unprotected Reset all
      // finished before releasing the stale file snapshot.
      await expect
        .poll(async () => (await read())['github.com:folderIconBindings'])
        .toBeUndefined();
      expect((await read())[fileKey]).toBeUndefined();
    } else {
      await expect.poll(() => hasLock('pending')).toBe(true);
      expect((await read())[fileKey]).toEqual({
        deploy: 'rust',
        notes: 'markdown',
      });
    }
    await editor.evaluate(() =>
      (
        globalThis as typeof globalThis & { releaseSave?(): void }
      ).releaseSave?.()
    );
    await expect(editor.getByRole('status')).toContainText('Saved');
    await expect.poll(async () => (await read())[fileKey]).toBeUndefined();
    expect((await read())[`${fileKey}:inherited-seed`]).toBeUndefined();
    await expect
      .poll(async () => (await read())['github.com:folderIconBindings'])
      .toBeUndefined();
    await explorer.reload();
    await display('python');
  } finally {
    await context.close();
  }
});

test('overlapping folder aliases do not claim a predictable explorer reset', async () => {
  const { context, explorer, options, open, read, display } =
    await openDeployFixture();
  try {
    await options.evaluate(() =>
      (globalThis as ExtensionWindow).chrome.storage.sync.set({
        'default:folderIconBindings': { '.scripts': 'images' },
        'github.com:folderIconBindings': {
          '.scripts': 'python',
          scripts: 'src',
        },
      })
    );
    await visitDeployExplorer(explorer);
    await display('folder-src', '.scripts');
    const picker = await open('folder', '.scripts');
    await expect(
      picker.getByRole('region', { name: 'Selection preview' })
    ).toContainText('Overlapping folder rules');
    await expect(
      picker.getByRole('link', { name: 'Open icon settings' })
    ).toBeVisible();
    await expect(
      picker.getByRole('button', { name: 'Reset to default' })
    ).toBeDisabled();
    await expect(picker.getByRole('button', { name: 'Save' })).toBeDisabled();
    await expect(picker.getByRole('radio').first()).toBeDisabled();
    await cancelPicker(picker, options);
    expect((await read())['github.com:folderIconBindings']).toEqual({
      '.scripts': 'python',
      scripts: 'src',
    });
  } finally {
    await context.close();
  }
});

test('legacy case variants display one logical binding and remove together', async () => {
  const { context, options, read } = await openDeployFixture();
  try {
    await options.evaluate(() => {
      const mixed = 'Readme',
        upper = 'README';
      return (globalThis as ExtensionWindow).chrome.storage.sync.set({
        'github.com:fileIconBindings': {
          [mixed]: 'python',
          [upper]: 'rust',
          notes: 'markdown',
        },
      });
    });
    const stored = (await read())['github.com:fileIconBindings'] as Record<
      string,
      string
    >;
    const [winner, icon] = Object.entries(stored)
      .filter(([name]) => name.toLowerCase() === 'readme')
      .at(-1)!;
    const dialog = await openSettings(options);
    const files = dialog
      .getByRole('heading', { name: 'File Icon Bindings' })
      .locator('..');
    const matchingRows = files.getByRole('textbox', {
      name: 'File name or extension',
    });
    await expect(matchingRows).toHaveCount(2);
    const row = files
      .locator('div')
      .filter({ has: options.locator(`input[value="${winner}"]`) })
      .filter({ has: options.getByRole('combobox', { name: 'Icon' }) })
      .last();
    await expect(row.getByRole('combobox', { name: 'Icon' })).toHaveValue(icon);
    await row.getByRole('button', { name: 'Remove binding' }).click();
    await expect
      .poll(async () => (await read())['github.com:fileIconBindings'])
      .toEqual({ notes: 'markdown' });
  } finally {
    await context.close();
  }
});
