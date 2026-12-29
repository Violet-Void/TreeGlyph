import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureContentScriptInjectedInTab } from './lib/content-script-registration';

type Listener = (
  message: { cmd: string },
  sender: object,
  respond: (value: unknown) => void
) => void;

const api = vi.hoisted(() => ({
  listeners: new Set<Listener>(),
  addListener: vi.fn(),
  hasListener: vi.fn(),
  sendMessage: vi.fn(),
  insertCSS: vi.fn(),
  executeScript: vi.fn(),
  getProvider: vi.fn(),
  initIconSizes: vi.fn(),
  getStoredConfig: vi.fn(),
  pageConfig: vi.fn(),
  addConfigListener: vi.fn(),
}));
vi.mock('webextension-polyfill', () => ({
  default: {
    runtime: {
      getURL: (file: string) => `chrome-extension://test/${file}`,
      onMessage: { addListener: api.addListener, hasListener: api.hasListener },
    },
    tabs: { sendMessage: api.sendMessage },
    storage: {
      sync: { get: api.getStoredConfig },
      onChanged: { addListener: api.addConfigListener },
    },
    scripting: { insertCSS: api.insertCSS, executeScript: api.executeScript },
  },
}));
vi.mock('./providers', () => ({ getGitProvider: api.getProvider }));
vi.mock('./lib/icon-sizes', () => ({ initIconSizes: api.initIconSizes }));
vi.mock('./lib/page-config', () => ({
  getResolvedPageConfig: api.pageConfig,
}));
vi.mock('./lib/user-config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./lib/user-config')>()),
  addConfigChangeListener: api.addConfigListener,
}));
vi.mock('material-icon-theme', () => ({ generateManifest: () => ({}) }));

const provider = { name: 'custom', selectors: { row: '.test-row' } };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

// A second executeScript evaluates a fresh bundle in the *same* isolated
// document. Reset module locals, but not that world's global or DOM.
async function injectBundle() {
  vi.resetModules();
  await import('./main');
}

function message(cmd: string) {
  expect(api.listeners.size).toBe(1);
  const respond = vi.fn();
  for (const listener of api.listeners) listener({ cmd }, {}, respond);
  return respond.mock.calls[0]?.[0];
}

describe('content script bootstrap', () => {
  const observers = new Set<MutationObserver>();
  let originalBody: HTMLElement;
  beforeEach(() => {
    originalBody = document.body;
    vi.resetAllMocks();
    api.listeners.clear();
    api.addListener.mockImplementation((cb: Listener) => api.listeners.add(cb));
    api.hasListener.mockImplementation((cb: Listener) => api.listeners.has(cb));
    api.getProvider.mockResolvedValue(provider);
    api.pageConfig.mockResolvedValue({ enabled: true, iconPack: 'react' });
    const observe = MutationObserver.prototype.observe;
    vi.spyOn(MutationObserver.prototype, 'observe').mockImplementation(
      function (this: MutationObserver, target, options) {
        observers.add(this);
        observe.call(this, target, options);
      }
    );
  });
  afterEach(() => {
    for (const observer of observers) observer.disconnect();
    observers.clear();
    if (document.body !== originalBody) document.body = originalBody;
    originalBody.removeAttribute('data-treeglyph-icons-size');
    Reflect.deleteProperty(
      globalThis,
      Symbol.for('treeglyph:content-bootstrap:v1')
    );
    Reflect.deleteProperty(globalThis, Symbol.for('treeglyph:paint-sidebar'));
    Reflect.deleteProperty(
      globalThis,
      Symbol.for('treeglyph:sidebar-document')
    );
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it.each(['contentScriptReady', 'init'])(
    'recovers a failed sidebar read on %s without reinstalling native observers',
    async (cmd) => {
      const scope = globalThis as typeof globalThis & Record<symbol, unknown>;
      scope[Symbol.for('treeglyph:sidebar-document')] = document;
      document.body.innerHTML =
        '<div id="treeglyph-root"><a class="node-item" title="a.py" data-treeglyph-material-type="blob" data-treeglyph-material-filename="a.py"><img class="node-item-icon" data-treeglyph-material-icon src="fallback.svg"></a></div>';
      const slot = document.querySelector('img')!;
      api.pageConfig.mockRejectedValueOnce(
        new Error('settings temporarily unavailable')
      );
      await injectBundle();
      await flush();
      expect(slot.getAttribute('src')).toBe('fallback.svg');
      const before = api.getProvider.mock.calls.length;
      expect(before).toBe(1);
      message(cmd);
      await flush();
      expect(slot.getAttribute('src')).toBe('chrome-extension://test/file.svg');
      const observersAfter = observers.size;
      message(cmd);
      message('contentScriptReady');
      await flush();
      expect(observers.size).toBe(observersAfter);
      expect(api.addConfigListener).toHaveBeenCalledTimes(2);
      expect(api.getProvider).toHaveBeenCalledTimes(before);
    }
  );

  it('coalesces sidebar recoveries arriving during a settings read that then fails', async () => {
    (globalThis as typeof globalThis & Record<symbol, unknown>)[
      Symbol.for('treeglyph:sidebar-document')
    ] = document;
    let rejectSidebar!: (error: Error) => void;
    api.pageConfig.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectSidebar = reject;
        })
    );
    await injectBundle();
    await flush();
    expect(api.pageConfig).toHaveBeenCalledTimes(2);
    message('contentScriptReady');
    message('init');
    message('init');
    expect(api.pageConfig).toHaveBeenCalledTimes(2);
    rejectSidebar(new Error('settings temporarily unavailable'));
    await flush();
    expect(api.pageConfig).toHaveBeenCalledTimes(3);
    expect(api.addConfigListener).toHaveBeenCalledTimes(2);
  });

  it('bootstraps once when popup and background both miss the ready probe', async () => {
    let completeProvider!: (value: typeof provider) => void;
    api.getProvider.mockReturnValue(
      new Promise((resolve) => {
        completeProvider = resolve;
      })
    );
    // Both contexts already saw no receiver. The tab then evaluates their two
    // bundles in order, while the first asynchronous initialization is pending.
    api.sendMessage.mockRejectedValue(new Error('no receiver'));
    let evaluations = Promise.resolve();
    api.executeScript.mockImplementation(() => {
      evaluations = evaluations.then(injectBundle);
      return evaluations;
    });
    await Promise.all([
      ensureContentScriptInjectedInTab(7),
      ensureContentScriptInjectedInTab(7),
    ]);
    completeProvider(provider);
    await flush();
    expect({
      injections: api.executeScript.mock.calls.length,
      receiverRegistrations: api.addListener.mock.calls.length,
      providerLookups: api.getProvider.mock.calls.length,
      sizeInitializations: api.initIconSizes.mock.calls.length,
      configListeners: api.addConfigListener.mock.calls.length,
      pageObservers: observers.size,
    }).toEqual({
      injections: 2,
      receiverRegistrations: 1,
      providerLookups: 1,
      sizeInitializations: 1,
      configListeners: 1,
      pageObservers: 1,
    });
    expect(message('contentScriptReady')).toBe(true);
  });

  it.each([
    { source: 'host override', hostSize: 'xl', expected: 'xl' },
    { source: 'global fallback', hostSize: null, expected: 'sm' },
  ])(
    'restores $source sizing when a loaded tab is recovered and its body is replaced',
    async ({ hostSize, expected }) => {
      const { initIconSizes } =
        await vi.importActual<typeof import('./lib/icon-sizes')>(
          './lib/icon-sizes'
        );
      api.initIconSizes.mockImplementation(initIconSizes);
      vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
      const sizeAttribute = 'data-treeglyph-icons-size';
      const hostKey = `${window.location.hostname}:iconSize`;
      api.getStoredConfig.mockImplementation(async (defaults: object) => ({
        ...defaults,
        'default:iconSize': 'sm',
        [hostKey]: hostSize,
      }));
      api.sendMessage.mockRejectedValue(new Error('no receiver'));
      api.executeScript.mockImplementation(injectBundle);

      await ensureContentScriptInjectedInTab(7);
      await vi.waitFor(() =>
        expect(document.body.getAttribute(sizeAttribute)).toBe(expected)
      );
      expect(api.executeScript).toHaveBeenCalledOnce();
      await injectBundle();
      await flush();
      expect(api.initIconSizes).toHaveBeenCalledOnce();
      expect(observers.size).toBe(2); // One page observer and one size observer.

      const previousBody = document.body;
      document.body = document.createElement('body');
      await vi.waitFor(() =>
        expect(document.body.getAttribute(sizeAttribute)).toBe(expected)
      );
      const reads = api.getStoredConfig.mock.calls.length;
      previousBody.removeAttribute(sizeAttribute);
      document.body.setAttribute('class', 'navigation');
      await flush();
      expect(api.getStoredConfig).toHaveBeenCalledTimes(reads);

      document.body.removeAttribute(sizeAttribute);
      await vi.waitFor(() =>
        expect(document.body.getAttribute(sizeAttribute)).toBe(expected)
      );
    }
  );

  // Use the real target matcher and customProviders storage contract. Popup
  // and background have independent transports into the same content world.
  async function mappingFixture() {
    const { getGitProvider, removeGitProvider } =
      await vi.importActual<typeof import('./providers')>('./providers');
    const host = window.location.host;
    removeGitProvider(host);
    const mappings: Record<string, string> = {};
    api.getStoredConfig.mockImplementation(async (key: string) => {
      if (key !== 'customProviders') throw new Error('unexpected storage key');
      return { customProviders: { ...mappings } };
    });
    api.getProvider.mockImplementation(getGitProvider);
    api.sendMessage.mockImplementation(
      async (_tab: number, { cmd }: { cmd: string }) => {
        if (!api.listeners.size) throw new Error('no receiver');
        return message(cmd);
      }
    );
    api.executeScript.mockImplementation(injectBundle);
    return () => {
      mappings[host] = 'gitea';
    };
  }
  const status = () =>
    document.documentElement.getAttribute('data-treeglyph-icons-status');

  it.each(['live', 'missing'])(
    'recovers a synced mapping after unsupported startup with a %s receiver',
    async (receiver) => {
      const syncMapping = await mappingFixture();
      await ensureContentScriptInjectedInTab(7);
      await flush();
      expect(status()).toBe('unsupported');
      syncMapping();
      if (receiver === 'missing') api.listeners.clear();

      await ensureContentScriptInjectedInTab(7);
      await flush();
      expect(status()).toBe('active');
      expect(
        document.documentElement.getAttribute('data-treeglyph-icons-provider')
      ).toBe(window.location.host);
      expect(api.executeScript).toHaveBeenCalledTimes(
        receiver === 'missing' ? 2 : 1
      );
      // Another popup readiness probe must not install a second page observer.
      await ensureContentScriptInjectedInTab(7);
      await flush();
      expect(api.getProvider).toHaveBeenCalledTimes(2);
      expect(api.listeners.size).toBe(1);
      expect(api.initIconSizes).toHaveBeenCalledOnce();
      expect(observers.size).toBe(1);
    }
  );

  it('rechecks the mapping on a second injection after both probes already missed', async () => {
    const syncMapping = await mappingFixture();
    let release!: () => void;
    const second = new Promise<void>((resolve) => {
      release = resolve;
    });
    api.executeScript
      .mockImplementationOnce(injectBundle)
      .mockImplementationOnce(async () => {
        await second;
        await injectBundle();
      });

    const firstRecovery = ensureContentScriptInjectedInTab(7);
    const queuedRecovery = ensureContentScriptInjectedInTab(7);
    await firstRecovery;
    await flush();
    expect(status()).toBe('unsupported');
    syncMapping();
    release();
    await queuedRecovery;
    await flush();
    // In particular, this path needs no spontaneous removal of the receiver.
    expect(status()).toBe('active');
    expect(api.getProvider).toHaveBeenCalledTimes(2);
  });

  it.each([true, false])(
    'coalesces recovery probes during a stale lookup (mapping synced: %s)',
    async (mapped) => {
      const syncMapping = await mappingFixture();
      let finish!: () => void;
      // The content world has already read its old snapshot. While its reply
      // is in flight, the background can learn about a new custom mapping.
      api.getStoredConfig.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve({ customProviders: {} });
          })
      );
      await ensureContentScriptInjectedInTab(7);
      if (mapped) syncMapping();
      await Promise.all(
        Array.from({ length: 3 }, () => ensureContentScriptInjectedInTab(7))
      );
      expect(api.getProvider).toHaveBeenCalledOnce();
      finish();
      await flush();
      expect(status()).toBe(mapped ? 'active' : 'unsupported');
      // At most one extra lookup for the burst; no polling or extra observers.
      expect(api.getProvider).toHaveBeenCalledTimes(2);
      expect(observers.size).toBe(mapped ? 1 : 0);
    }
  );

  it('does not install a second observer if an explicit init joins a successful startup', async () => {
    let finish!: (value: typeof provider) => void;
    api.getProvider.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
    await injectBundle();
    expect(message('init')).toBeNull();
    finish(provider);
    await flush();
    expect(status()).toBe('active');
    expect(api.getProvider).toHaveBeenCalledOnce();
    expect(observers.size).toBe(1);
  });

  it('still handles an explicit init after a provider mapping is added', async () => {
    api.getProvider.mockResolvedValueOnce(null);
    await injectBundle();
    await flush();
    expect(
      document.documentElement.getAttribute('data-treeglyph-icons-status')
    ).toBe('unsupported');
    expect(message('init')).toBeNull();
    await flush();
    expect(api.getProvider).toHaveBeenCalledTimes(2);
    expect(
      document.documentElement.getAttribute('data-treeglyph-icons-status')
    ).toBe('active');
    expect(api.addListener).toHaveBeenCalledTimes(1);
    expect(api.initIconSizes).toHaveBeenCalledTimes(1);
    expect(observers.size).toBe(1);
  });

  it('a failed initialization can retry without duplicating listeners', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.getProvider.mockRejectedValueOnce(new Error('storage unavailable'));
    await injectBundle();
    await flush();
    expect(
      document.documentElement.getAttribute('data-treeglyph-icons-status')
    ).toBe('error');
    expect(message('contentScriptReady')).toBe(true);
    await flush();
    expect(
      document.documentElement.getAttribute('data-treeglyph-icons-status')
    ).toBe('active');
    expect(api.getProvider).toHaveBeenCalledTimes(2);
    expect(api.addListener).toHaveBeenCalledTimes(1);
    expect(api.initIconSizes).toHaveBeenCalledTimes(1);
    expect(observers.size).toBe(1);
  });

  it('can retry listener installation and restore a missing receiver without another observer', async () => {
    api.addListener.mockImplementationOnce(() => {
      throw new Error('receiver unavailable');
    });
    await expect(injectBundle()).rejects.toThrow('receiver unavailable');
    await injectBundle();
    await flush();
    expect(api.listeners.size).toBe(1);
    expect(observers.size).toBe(1);

    api.listeners.clear();
    await injectBundle();
    await flush();
    expect(message('contentScriptReady')).toBe(true);
    expect(api.getProvider).toHaveBeenCalledTimes(1);
    expect(api.initIconSizes).toHaveBeenCalledTimes(1);
    expect(observers.size).toBe(1);
  });
});
