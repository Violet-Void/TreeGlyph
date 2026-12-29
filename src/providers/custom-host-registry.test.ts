import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }));
vi.mock('webextension-polyfill', () => ({
  default: { storage: { sync: storage } },
}));

// Use the real persisted mapping, provider factories, URL matcher and Options
// domain loader. Mock only the browser's async storage boundary.
describe('custom provider hostnames that match adapter IDs', () => {
  let saved: Record<string, string>;
  beforeEach(() => {
    vi.resetModules();
    saved = {};
    storage.get.mockImplementation(async () => ({
      customProviders: { ...saved },
    }));
    storage.set.mockImplementation(async ({ customProviders }) => {
      saved = { ...customProviders };
    });
  });

  it('hydrates a stored short host without losing the public site or adapter', async () => {
    saved.gitlab = 'gitea';
    const { getGitProvider, getSelfHostableProviderNames, providers } =
      await import('./index');
    const { getDomains } = await import('../ui/options/api/domains');

    const custom = await getGitProvider('http://gitlab/group/repo');
    expect(custom).toMatchObject({
      name: 'gitlab',
      isCustom: true,
      selectors: { detect: providers.gitea().selectors.detect },
    });
    expect(await getGitProvider('https://gitlab.com/group/repo')).toMatchObject(
      {
        name: 'gitlab',
        isCustom: false,
        selectors: { detect: providers.gitlab().selectors.detect },
      }
    );
    expect(await getDomains()).toEqual(
      expect.arrayContaining([
        { name: 'gitlab', isCustom: true, isDefault: false },
        { name: 'gitlab.com', isCustom: false, isDefault: false },
      ])
    );
    expect(getSelfHostableProviderNames()).toContain('gitlab');
  });

  it('preserves the built-in across the popup add and Options delete paths', async () => {
    const { addCustomProvider, removeCustomProvider } = await import(
      '../lib/custom-providers'
    );
    const { getGitProvider, getSelfHostableProviderNames } = await import(
      './index'
    );
    const { getDomains } = await import('../ui/options/api/domains');
    await addCustomProvider('gitlab', 'gitlab');
    expect(await getGitProvider('http://gitlab/group/repo')).toMatchObject({
      isCustom: true,
    });
    expect(getSelfHostableProviderNames()).toContain('gitlab');
    expect(await getGitProvider('https://gitlab.com/group/repo')).toMatchObject(
      { isCustom: false }
    );

    await removeCustomProvider('gitlab');
    expect(await getGitProvider('http://gitlab/group/repo')).toBeNull();
    expect(await getGitProvider('https://gitlab.com/group/repo')).toMatchObject(
      { isCustom: false }
    );
    expect((await getDomains()).map((domain) => domain.name)).toContain(
      'gitlab.com'
    );
  });

  it('does not hide built-ins when a synced adapter is unavailable locally', async () => {
    saved.gitlab = 'unknown-adapter';
    saved['git.example.local'] = 'gitea';
    const { getGitProvider } = await import('./index');
    expect(await getGitProvider('http://gitlab')).toBeNull();
    expect(await getGitProvider('https://gitlab.com')).toMatchObject({
      isCustom: false,
    });
    expect(await getGitProvider('https://git.example.local')).toMatchObject({
      isCustom: true,
    });
  });

  it('uses a replacement mapping saved from another extension context', async () => {
    saved.gitlab = 'gitea';
    const { getGitProvider, providers } = await import('./index');
    const { addCustomProvider } = await import('../lib/custom-providers');
    const url = 'http://gitlab/group/repo';
    expect((await getGitProvider(url))?.selectors.detect).toBe(
      providers.gitea().selectors.detect
    );
    // The popup writes storage; this warm content context receives no local registry call.
    await addCustomProvider('gitlab', 'gitlab');
    expect((await getGitProvider(url))?.selectors.detect).toBe(
      providers.gitlab().selectors.detect
    );
  });

  it('drops a mapping deleted by another context on the next lookup', async () => {
    saved.gitlab = 'gitlab';
    const { getGitProvider } = await import('./index');
    const { removeCustomProvider } = await import('../lib/custom-providers');
    const { getDomains } = await import('../ui/options/api/domains');
    expect(await getGitProvider('http://gitlab/group/repo')).toMatchObject({
      isCustom: true,
    });
    await removeCustomProvider('gitlab');
    expect(await getGitProvider('http://gitlab/group/repo')).toBeNull();
    expect((await getDomains()).map((domain) => domain.name)).not.toContain(
      'gitlab'
    );
    expect(await getGitProvider('https://gitlab.com/group/repo')).toMatchObject(
      { isCustom: false }
    );
  });

  it('does not rehydrate the deleted host while its storage write is pending', async () => {
    saved.gitlab = 'gitlab';
    const { removeCustomProvider } = await import('../lib/custom-providers');
    const { getGitProvider } = await import('./index');
    const { getDomains } = await import('../ui/options/api/domains');
    await getDomains();
    let finish!: () => void;
    storage.set.mockImplementationOnce(
      ({ customProviders }) =>
        new Promise<void>((resolve) => {
          finish = () => {
            saved = { ...customProviders };
            resolve();
          };
        })
    );

    let refreshed = false;
    const update = removeCustomProvider('gitlab').then(async () => {
      const domains = await getDomains();
      refreshed = true;
      return domains;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const refreshedBeforeWrite = refreshed;
    finish();
    const domains = await update;
    expect(refreshedBeforeWrite).toBe(false);
    expect(domains.some((d) => d.name === 'gitlab')).toBe(false);
    expect(await getGitProvider('https://gitlab.com/group/repo')).toMatchObject(
      { isCustom: false }
    );
  });
});
