import { generateManifest } from 'material-icon-theme';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  readExplorerSetting,
  resetExplorerSetting,
  saveBindingChanges,
} from './icon-binding-config';
import { readBindingMaps, updateBindingMap } from './user-config';

vi.mock('webextension-polyfill', () => ({
  default: { storage: { managed: { get: async () => ({}) } } },
}));

vi.mock('./user-config', () => ({
  readBindingMaps: vi.fn(),
  updateBindingMap: vi.fn(),
}));

const config = 'fileIconBindings';
const domain = 'github.com';
const mixedNote = 'Note',
  upperNote = 'NOTE';
const mixedDeploy = 'Deploy',
  upperDeploy = 'DEPLOY';
const commit = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(updateBindingMap).mockImplementation(
    async (config, domain, update) => {
      const result = await update(await readBindingMaps(config, domain));
      return commit(result?.bindings ?? result);
    }
  );
});
describe('icon-binding edits', () => {
  it('keeps unrelated rules, including wildcards, on rename', async () => {
    vi.mocked(readBindingMaps).mockResolvedValue({
      own: { '*.ts': 'typescript', other: 'go', old: 'python' },
      defaults: {},
      seed: null,
    });
    await saveBindingChanges(
      config,
      domain,
      { old: 'python' },
      { next: 'python' },
      false
    );
    expect(commit).toHaveBeenCalledWith({
      '*.ts': 'typescript',
      other: 'go',
      next: 'python',
    });
  });
  it('will not overwrite a different value when the casing of a binding changes', async () => {
    vi.mocked(readBindingMaps).mockResolvedValue({
      own: { [mixedNote]: 'markdown', [upperNote]: 'rust' },
      defaults: {},
      seed: null,
    });
    expect((await readExplorerSetting(config, domain, 'note')).value).toBe(
      'rust'
    );
    await expect(
      saveBindingChanges(
        config,
        domain,
        { note: 'markdown' },
        { [mixedNote]: 'python' },
        true
      )
    ).rejects.toThrow('changed');
    expect(commit).not.toHaveBeenCalled();
  });
  it('does not re-create a cleared domain override on a repeated reset', async () => {
    vi.mocked(readBindingMaps).mockResolvedValue({
      own: null,
      defaults: {},
      seed: null,
    });
    await saveBindingChanges(config, domain, { readme: 'markdown' }, {}, false);
    expect(commit).toHaveBeenCalledWith(undefined);
  });
});

describe('explorer reset', () => {
  it('restores inheritance without copying the saved default map', async () => {
    vi.mocked(readBindingMaps).mockResolvedValue({
      own: { other: 'go', deploy: 'rust' },
      defaults: { [mixedDeploy]: 'python', other: 'go', lint: 'rust' },
      seed: {
        name: 'deploy',
        peerFingerprint: 'verified by the storage layer',
      },
    });
    const initial = await readExplorerSetting(config, domain, 'deploy');
    expect(initial).toEqual({
      value: 'rust',
      reset: { source: 'inherit', value: 'python' },
    });
    await resetExplorerSetting(
      config,
      domain,
      'deploy',
      initial.value,
      initial.reset!
    );
    expect(commit).toHaveBeenCalledWith(null);
  });

  it('restores the current default for one name without erasing independent domain choices', async () => {
    const defaults = { [mixedDeploy]: 'python', other: 'go' };
    vi.mocked(readBindingMaps).mockResolvedValue({
      own: { other: 'rust', [upperDeploy]: 'ruby' },
      defaults,
      seed: null,
    });
    const initial = await readExplorerSetting(config, domain, 'deploy');
    expect(initial).toEqual({
      value: 'ruby',
      reset: { source: 'copy', value: 'python' },
    });
    await resetExplorerSetting(
      config,
      domain,
      'deploy',
      initial.value,
      initial.reset!
    );
    expect(commit).toHaveBeenCalledWith({
      other: 'rust',
      [mixedDeploy]: 'python',
    });
    vi.mocked(readBindingMaps).mockResolvedValue({
      own: { other: 'rust', [mixedDeploy]: 'python' },
      defaults,
      seed: null,
    });
    expect(
      (await readExplorerSetting(config, domain, 'deploy')).reset
    ).toBeNull();
  });

  it('keeps unrelated folder alias order rather than resuming global inheritance', async () => {
    const own = { '.scripts': 'python', scripts: 'src', art: 'images' };
    vi.mocked(readBindingMaps).mockResolvedValue({
      own,
      defaults: { scripts: 'src', '.scripts': 'python' },
      seed: null,
    });
    const initial = await readExplorerSetting(
      'folderIconBindings',
      domain,
      'art'
    );
    expect(initial.reset).toEqual({ source: 'automatic', value: null });
    await resetExplorerSetting(
      'folderIconBindings',
      domain,
      'art',
      initial.value,
      initial.reset!
    );
    expect(Object.keys(commit.mock.calls[0][0])).toEqual([
      '.scripts',
      'scripts',
    ]);
  });

  it('does not replace a reset preview with newly changed defaults at save time', async () => {
    vi.mocked(readBindingMaps).mockResolvedValue({
      own: { deploy: 'rust' },
      defaults: { deploy: 'go' },
      seed: {
        name: 'deploy',
        peerFingerprint: 'verified by the storage layer',
      },
    });
    await expect(
      resetExplorerSetting(config, domain, 'deploy', 'rust', {
        source: 'inherit',
        value: 'python',
      })
    ).rejects.toThrow('changed');
    expect(commit).not.toHaveBeenCalled();
  });
});

describe('overlapping explorer folder rules', () => {
  const config = 'folderIconBindings';

  it('covers the aliases generated by Material for a configured folder', async () => {
    const name = 'dot-alias-probe';
    const own = { [name]: 'python' };
    const generated = generateManifest({ folders: { associations: own } });
    vi.mocked(readBindingMaps).mockResolvedValue({
      own,
      defaults: {},
      seed: null,
    });
    const aliases = Object.entries(generated.folderNames ?? {}).filter(
      ([candidate, icon]) =>
        candidate.includes(name) &&
        candidate !== name &&
        icon === 'folder-python'
    );
    expect(aliases).toHaveLength(4);
    for (const [alias] of aliases) {
      expect(await readExplorerSetting(config, domain, alias)).toEqual({
        value: null,
        reset: null,
        aliasConflict: 'edit',
      });
    }
  });

  it('can edit but not reset when a newly inherited alias would overlap', async () => {
    vi.mocked(readBindingMaps).mockResolvedValue({
      own: { '.scripts': 'python' },
      defaults: { '.scripts': 'images', scripts: 'src' },
      seed: {
        name: '.scripts',
        peerFingerprint: 'verified by the storage layer',
      },
    });
    expect(await readExplorerSetting(config, domain, '.scripts')).toEqual({
      value: 'python',
      reset: null,
      aliasConflict: 'reset',
    });
  });

  it('refuses a stale picker save or reset after another editor adds an overlapping alias', async () => {
    vi.mocked(readBindingMaps).mockResolvedValue({
      own: { '.scripts': 'python', scripts: 'src' },
      defaults: { '.scripts': 'images' },
      seed: null,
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
      resetExplorerSetting(config, domain, '.scripts', 'python', {
        source: 'copy',
        value: 'images',
      })
    ).rejects.toThrow('overlap');
    expect(commit).not.toHaveBeenCalled();
  });
});
