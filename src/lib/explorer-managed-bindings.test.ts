import { generateManifest } from 'material-icon-theme';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  readExplorerSetting,
  resetExplorerSetting,
  saveBindingChanges,
} from './icon-binding-config';
import { getResolvedPageConfig } from './page-config';
import { clearConfig } from './user-config';

type Values = Record<string, unknown>;
const storage = vi.hoisted(() => ({
  sync: {} as Values,
  managed: {} as Values,
  policyUnavailable: false,
}));
vi.mock('webextension-polyfill', () => ({
  default: {
    storage: {
      managed: {
        get: async () => {
          if (storage.policyUnavailable)
            throw new Error('Managed storage unavailable');
          return storage.managed;
        },
      },
      sync: {
        get: async (keys: string[] | Record<string, unknown>) => {
          if (Array.isArray(keys))
            return Object.fromEntries(
              keys.map((key) => [key, storage.sync[key]])
            );
          return Object.fromEntries(
            Object.entries(keys).map(([key, fallback]) => [
              key,
              storage.sync[key] ?? fallback,
            ])
          );
        },
        set: async (items: Values) => {
          Object.assign(storage.sync, items);
        },
        remove: async (keys: string[]) => {
          for (const key of keys) delete storage.sync[key];
        },
      },
    },
  },
}));

const config = 'folderIconBindings';
const domain = 'github.com';
const ownKey = `${domain}:${config}`;
const defaultKey = `default:${config}`;

async function folderIcons() {
  const page = await getResolvedPageConfig(domain);
  const manifest = generateManifest({
    activeIconPack: page.iconPack,
    folders: { associations: page.folderBindings },
  });
  return manifest.folderNames;
}

async function folderIcon(name: string) {
  return (await folderIcons())?.[name.toLowerCase()];
}

beforeEach(async () => {
  storage.sync = {};
  storage.managed = {};
  storage.policyUnavailable = false;
  const { webcrypto } = await vi.importActual<{ webcrypto: Crypto }>(
    'node:crypto'
  );
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('navigator', {
    locks: {
      request: async (_: string, action: () => Promise<void>) => action(),
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('managed policy and the explorer picker', () => {
  it('refuses queued folder edits after managed policy adds an alias the renderer uses', async () => {
    storage.sync[ownKey] = { '.scripts': 'python', notes: 'images' };
    storage.sync[defaultKey] = { '.scripts': 'images' };
    storage.managed = { [config]: { '.scripts': 'images' } };
    expect(await folderIcon('.scripts')).toBe('folder-python');
    const initial = await readExplorerSetting(config, domain, '.scripts');
    expect(initial.reset).toEqual({ source: 'copy', value: 'images' });

    const policy = { '.scripts': 'images', scripts: 'src' };
    storage.managed = { [config]: policy };
    expect(await folderIcon('.scripts')).toBe('folder-src');
    expect(await readExplorerSetting(config, domain, '.scripts')).toEqual({
      value: null,
      reset: null,
      aliasConflict: 'edit',
    });
    await expect(
      saveBindingChanges(
        config,
        domain,
        { '.scripts': 'python' },
        { '.scripts': 'images' },
        true
      )
    ).rejects.toThrow('overlap');
    await expect(
      resetExplorerSetting(
        config,
        domain,
        '.scripts',
        initial.value,
        initial.reset!
      )
    ).rejects.toThrow('overlap');

    expect(storage.sync[ownKey]).toEqual({
      '.scripts': 'python',
      notes: 'images',
    });
    expect(storage.managed[config]).toEqual(policy);
    expect(await folderIcon('.scripts')).toBe('folder-src');
  });

  it('shows the managed fallback, allows an exact override, then restores live defaults and policy', async () => {
    storage.sync[defaultKey] = { notes: 'docs' };
    storage.managed = { [config]: { scripts: 'images', config: 'src' } };
    expect(await readExplorerSetting(config, domain, 'scripts')).toEqual({
      value: null,
      currentValue: 'images',
      reset: null,
    });
    expect(await folderIcon('scripts')).toBe('folder-images');

    await saveBindingChanges(config, domain, {}, { scripts: 'python' }, true);
    // The renderer creates one manifest per configuration, not one per row.
    expect(await folderIcons()).toMatchObject({
      scripts: 'folder-python',
      config: 'folder-src',
    });
    storage.sync[defaultKey] = { notes: 'docs', lint: 'src' };
    const afterSave = await readExplorerSetting(config, domain, 'scripts');
    expect(afterSave.reset).toEqual({ source: 'inherit', value: 'images' });
    await resetExplorerSetting(
      config,
      domain,
      'scripts',
      afterSave.value,
      afterSave.reset!
    );
    expect(storage.sync[ownKey]).toBeUndefined();
    expect(await folderIcons()).toMatchObject({
      scripts: 'folder-images',
      lint: 'folder-src',
      notes: 'folder-docs',
    });
    expect(storage.managed[config]).toEqual({
      scripts: 'images',
      config: 'src',
    });

    await saveBindingChanges(config, domain, {}, { scripts: 'python' }, true);
    await clearConfig(config, domain);
    expect(await folderIcons()).toMatchObject({
      scripts: 'folder-images',
      lint: 'folder-src',
    });
    expect(storage.managed[config]).toEqual({
      scripts: 'images',
      config: 'src',
    });
  });

  it('reports the live winner and refuses a case-variant write that policy would shadow', async () => {
    const mixed = 'Readme';
    storage.sync[ownKey] = { [mixed]: 'python' };
    storage.managed = { [config]: { [mixed]: 'images', readme: 'src' } };
    expect(await folderIcon(mixed)).toBe('folder-src');
    expect(await readExplorerSetting(config, domain, mixed)).toMatchObject({
      value: 'python',
      currentValue: 'src',
    });
    await expect(
      saveBindingChanges(
        config,
        domain,
        { [mixed]: 'python' },
        { [mixed]: 'docs' },
        true
      )
    ).rejects.toThrow('managed icon rule');
    expect(storage.sync[ownKey]).toEqual({ [mixed]: 'python' });
  });
});

describe('managed file bindings', () => {
  it('rejects stale exact-file reset previews and restores the current managed icon on retry', async () => {
    const config = 'fileIconBindings';
    const ownKey = `${domain}:${config}`;
    const name = 'deploy';
    const currentIcon = async () => {
      const resolved = await getResolvedPageConfig(domain);
      return generateManifest({
        activeIconPack: resolved.iconPack,
        files: { associations: resolved.fileBindings },
      }).fileNames?.[name];
    };
    storage.managed = { [config]: { deploy: 'python' } };
    expect(await currentIcon()).toBe('python');
    expect(await readExplorerSetting(config, domain, name)).toMatchObject({
      value: null,
      currentValue: 'python',
    });
    await saveBindingChanges(config, domain, {}, { deploy: 'rust' }, true);
    expect(await currentIcon()).toBe('rust');
    const staged = await readExplorerSetting(config, domain, name);
    expect(staged.reset).toEqual({ source: 'inherit', value: 'python' });

    storage.policyUnavailable = true;
    expect((await readExplorerSetting(config, domain, name)).reset).toEqual({
      source: 'inherit',
      value: null,
    });
    await expect(
      resetExplorerSetting(config, domain, name, staged.value, staged.reset!)
    ).rejects.toThrow('changed');
    storage.policyUnavailable = false;

    storage.managed = { [config]: { deploy: 'go' } };
    await expect(
      resetExplorerSetting(config, domain, name, staged.value, staged.reset!)
    ).rejects.toThrow('changed');
    expect(storage.sync[ownKey]).toEqual({ deploy: 'rust' });

    const reopened = await readExplorerSetting(config, domain, name);
    expect(reopened.reset).toEqual({ source: 'inherit', value: 'go' });
    await resetExplorerSetting(
      config,
      domain,
      name,
      reopened.value,
      reopened.reset!
    );
    expect(await currentIcon()).toBe('go');
    expect(storage.sync[ownKey]).toBeUndefined();
    expect(storage.sync[`default:${config}`]).toBeUndefined();
    expect(storage.managed[config]).toEqual({ deploy: 'go' });
  });
});
