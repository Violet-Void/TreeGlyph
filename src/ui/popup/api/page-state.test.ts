import { getByRole, queryByRole, within } from '@testing-library/dom';
import { act, createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Browser from 'webextension-polyfill';
import Popup from '../components/main';
import { requestAccess } from './access';
import { checkPageState, PageState } from './page-state';

const browser = vi.hoisted(() => ({
  permissions: { contains: vi.fn(), request: vi.fn() },
  storage: {
    sync: { get: vi.fn(), set: vi.fn(async () => {}) },
    local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) },
    onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
  },
  scripting: {
    getRegisteredContentScripts: vi.fn(),
    registerContentScripts: vi.fn(),
    insertCSS: vi.fn(),
    executeScript: vi.fn(),
  },
  runtime: { getManifest: vi.fn(() => ({ version: 'test' })) },
  tabs: { query: vi.fn(), sendMessage: vi.fn() },
}));
vi.mock('webextension-polyfill', () => ({ default: browser }));

const savedTab = {
  id: 17,
  url: 'https://git.example.test:8443/group/project',
} as Browser.Tabs.Tab;
const hostGrant = {
  permissions: ['activeTab'],
  origins: ['*://git.example.test/*'],
};

describe('popup host access', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    browser.storage.sync.get.mockResolvedValue({
      customProviders: { 'git.example.test': 'gitlab' },
    });
    browser.permissions.contains.mockResolvedValue(false);
    browser.scripting.getRegisteredContentScripts.mockResolvedValue([]);
    browser.tabs.sendMessage.mockRejectedValue(new Error('no receiver'));
  });

  it('does not trust a saved mapping as permission or inject without a grant', async () => {
    expect(await checkPageState(savedTab)).toBe(PageState.AskForAccess);
    expect(browser.permissions.contains).toHaveBeenCalledWith(hostGrant);
    expect(browser.permissions.request).not.toHaveBeenCalled();
    expect(browser.scripting.registerContentScripts).not.toHaveBeenCalled();
    expect(browser.scripting.executeScript).not.toHaveBeenCalled();
  });

  it('restores a saved provider after an explicit grant without asking for its type again', async () => {
    expect(await checkPageState(savedTab)).toBe(PageState.AskForAccess);
    browser.permissions.request.mockResolvedValue(true);
    expect(await requestAccess(savedTab)).toBe(true);
    expect(browser.permissions.request).toHaveBeenCalledWith(hostGrant);
    expect(browser.scripting.executeScript).toHaveBeenCalledTimes(1);

    // Registration and injection completed before the popup checks again.
    browser.permissions.contains.mockResolvedValue(true);
    const [[registration]] =
      browser.scripting.registerContentScripts.mock.calls[0];
    browser.scripting.getRegisteredContentScripts.mockResolvedValue([
      registration,
    ]);
    browser.tabs.sendMessage.mockResolvedValue(true);
    expect(await checkPageState(savedTab)).toBe(PageState.Supported);
    expect(browser.scripting.registerContentScripts).toHaveBeenCalledTimes(1);
    expect(browser.scripting.executeScript).toHaveBeenCalledTimes(1);
  });

  it('repairs missing registration and injection when permission already exists', async () => {
    browser.permissions.contains.mockResolvedValue(true);
    expect(await checkPageState(savedTab)).toBe(PageState.Supported);
    expect(browser.scripting.registerContentScripts).toHaveBeenCalledWith([
      expect.objectContaining({ matches: hostGrant.origins }),
    ]);
    expect(browser.tabs.sendMessage).toHaveBeenCalledWith(17, {
      cmd: 'contentScriptReady',
    });
    expect(browser.scripting.executeScript).toHaveBeenCalledWith({
      files: ['./main.js'],
      target: { tabId: 17 },
    });
    expect(browser.permissions.request).not.toHaveBeenCalled();
  });

  it('leaves built-in hosts on the static script path', async () => {
    expect(
      await checkPageState({ ...savedTab, url: 'https://github.com/acme/repo' })
    ).toBe(PageState.Supported);
    expect(browser.permissions.contains).not.toHaveBeenCalled();
    expect(
      browser.scripting.getRegisteredContentScripts
    ).not.toHaveBeenCalled();
  });

  it('keeps new-host onboarding distinct from known-provider recovery', async () => {
    const tab = { ...savedTab, url: 'https://unknown.example.test/' };
    expect(await checkPageState(tab)).toBe(PageState.AskForAccess);
    browser.permissions.contains.mockResolvedValue(true);
    expect(await checkPageState(tab)).toBe(PageState.HasAccess);
  });

  it.each([
    'about:blank',
    'chrome://settings/',
    'ftp://github.com/repo',
    undefined,
  ])('does not probe host access for unsupported URL %s', async (url) => {
    expect(await checkPageState({ ...savedTab, url })).toBe(
      PageState.NotSupported
    );
    expect(browser.permissions.contains).not.toHaveBeenCalled();
  });
});

it.each([false, true])(
  'restores the saved host in the actual popup (initial grant: %s)',
  async (initialGrant) => {
    vi.clearAllMocks();
    let granted = initialGrant;
    let registered: { id: string; matches: string[] } | null = null;
    let injected = false;
    browser.tabs.query.mockResolvedValue([savedTab]);
    browser.storage.sync.get.mockImplementation(async (keys: unknown) =>
      keys === 'customProviders'
        ? { customProviders: { 'git.example.test': 'gitlab' } }
        : Array.isArray(keys)
          ? {}
          : keys
    );
    browser.permissions.contains.mockImplementation(async () => granted);
    browser.permissions.request.mockImplementation(async () => {
      granted = true;
      return true;
    });
    browser.scripting.getRegisteredContentScripts.mockImplementation(
      async () => (registered ? [registered] : [])
    );
    browser.scripting.registerContentScripts.mockImplementation(
      async ([script]) => {
        registered = script;
      }
    );
    browser.tabs.sendMessage.mockImplementation(
      async (_id: number, message: { cmd: string }) => {
        if (message.cmd !== 'contentScriptReady' || !injected)
          throw new Error('not ready');
        return true;
      }
    );
    browser.scripting.executeScript.mockImplementation(async () => {
      injected = true;
    });
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    try {
      await act(async () => {
        root.render(createElement(StrictMode, null, createElement(Popup)));
      });
      const defaults = getByRole(container, 'group', {
        name: 'Settings for default',
      });
      expect(
        within(defaults).getByRole('checkbox', { name: 'Enable icons' })
      ).toBeTruthy();
      if (!initialGrant) {
        const grant = getByRole(container, 'button', { name: 'Grant Access' });
        expect(
          queryByRole(container, 'group', {
            name: 'Settings for git.example.test',
          })
        ).toBeNull();
        await act(async () => {
          within(defaults)
            .getByRole('checkbox', { name: 'Enable icons' })
            .click();
        });
        expect(browser.storage.sync.set).toHaveBeenCalledWith({
          'default:extEnabled': false,
        });
        expect(browser.scripting.executeScript).not.toHaveBeenCalled();
        expect(browser.permissions.request).not.toHaveBeenCalled();
        expect(browser.permissions.request).not.toHaveBeenCalled();
        browser.permissions.request.mockResolvedValueOnce(false);
        await act(async () => {
          grant.click();
        });
        expect(getByRole(container, 'button', { name: 'Grant Access' })).toBe(
          grant
        );
        expect(browser.scripting.executeScript).not.toHaveBeenCalled();
        await act(async () => {
          grant.click();
        });
      } else {
        expect(browser.permissions.request).not.toHaveBeenCalled();
      }
      expect(
        within(
          getByRole(container, 'group', {
            name: 'Settings for git.example.test',
          })
        ).getByRole('checkbox', { name: 'Enable icons' })
      ).toBeTruthy();
      expect(
        queryByRole(container, 'button', { name: 'Add custom provider' })
      ).toBeNull();
      expect(browser.scripting.registerContentScripts).toHaveBeenCalledTimes(1);
      expect(browser.scripting.executeScript).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => root.unmount());
      container.remove();
      vi.unstubAllGlobals();
    }
  }
);
