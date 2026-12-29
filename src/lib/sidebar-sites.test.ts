import { describe, expect, it, vi } from 'vitest';
import Browser from 'webextension-polyfill';
import { sidebarSite, startSidebarMenu } from './sidebar-sites';

vi.mock('webextension-polyfill', () => ({
  default: {
    contextMenus: { create: vi.fn(), onClicked: { addListener: vi.fn() } },
    storage: { local: { set: vi.fn() } },
    runtime: { onInstalled: { addListener: vi.fn() } },
    permissions: {
      request: vi.fn(),
      contains: vi.fn(),
      onRemoved: { addListener: vi.fn() },
    },
    scripting: {
      getRegisteredContentScripts: vi.fn(),
      registerContentScripts: vi.fn(),
      unregisterContentScripts: vi.fn(),
    },
  },
}));

describe('independent sidebar site registrations', () => {
  it('only accepts optional http(s) sites and does not widen to subdomains', () => {
    for (const url of [
      undefined,
      'not a URL',
      'file:///repo',
      'chrome://settings',
      'https://github.com/acme/demo',
    ])
      expect(sidebarSite(url)).toBeUndefined();
    expect(sidebarSite('https://git.internal:8443/group/repo')?.match).toBe(
      'https://git.internal/*'
    );
    expect(sidebarSite('http://git.internal')?.id).not.toBe(
      sidebarSite('https://git.internal')?.id
    );
  });
  it('enables both modules only after an explicit site grant; disables just its own registration', async () => {
    startSidebarMenu();
    const click = vi.mocked(Browser.contextMenus.onClicked.addListener).mock
      .calls[0][0] as unknown as (
      info: { menuItemId: string },
      tab: { id: number; url: string }
    ) => Promise<void>;
    const canonical = { id: 1, url: 'https://github.com/acme/demo' };
    await click({ menuItemId: 'treeglyph-sidebar-disable' }, canonical);
    await click({ menuItemId: 'treeglyph-sidebar-enable' }, canonical);
    expect(vi.mocked(Browser.storage.local.set).mock.calls).toEqual([
      [{ treeglyphGithubSidebar: false }],
      [{ treeglyphGithubSidebar: true }],
    ]);
    expect(Browser.permissions.request).not.toHaveBeenCalled();
    expect(
      Browser.scripting.getRegisteredContentScripts
    ).not.toHaveBeenCalled();
    const tab = { id: 1, url: 'https://example.test/repo' };
    const site = sidebarSite(tab.url)!;
    vi.mocked(Browser.permissions.request).mockResolvedValueOnce(false);
    await click({ menuItemId: 'treeglyph-sidebar-enable' }, tab);
    expect(Browser.scripting.registerContentScripts).not.toHaveBeenCalled();
    vi.mocked(Browser.permissions.request).mockResolvedValueOnce(true);
    vi.mocked(
      Browser.scripting.getRegisteredContentScripts
    ).mockResolvedValueOnce([]);
    await click({ menuItemId: 'treeglyph-sidebar-enable' }, tab);
    expect(Browser.scripting.registerContentScripts).toHaveBeenCalledWith([
      {
        id: site.id,
        matches: [site.match],
        js: [
          'main.js',
          'sidebar/firefox-shim.js',
          'sidebar/browser-polyfill.js',
          'sidebar/content.js',
        ],
        css: ['injected-sidebar.css'],
        runAt: 'document_idle',
      },
    ]);
    vi.mocked(
      Browser.scripting.getRegisteredContentScripts
    ).mockResolvedValueOnce([{ id: site.id }]);
    await click({ menuItemId: 'treeglyph-sidebar-disable' }, tab);
    expect(Browser.scripting.unregisterContentScripts).toHaveBeenCalledWith({
      ids: [site.id],
    });
  });
});
