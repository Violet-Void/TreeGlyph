import { beforeEach, describe, expect, it, vi } from 'vitest';
import Browser from 'webextension-polyfill';
import {
  CONTENT_SCRIPT_ID,
  ensureContentScriptRegisteredForTab,
  getContentScriptPattern,
  registerContentScriptForHost,
} from './content-script-registration';

vi.mock('webextension-polyfill', () => ({
  default: {
    scripting: {
      getRegisteredContentScripts: vi.fn(),
      registerContentScripts: vi.fn(),
      updateContentScripts: vi.fn(),
      executeScript: vi.fn(),
      insertCSS: vi.fn(),
    },
    tabs: {
      sendMessage: vi.fn(),
    },
  },
}));

const scripting = Browser.scripting as unknown as {
  getRegisteredContentScripts: ReturnType<typeof vi.fn>;
  registerContentScripts: ReturnType<typeof vi.fn>;
  updateContentScripts: ReturnType<typeof vi.fn>;
  executeScript: ReturnType<typeof vi.fn>;
  insertCSS: ReturnType<typeof vi.fn>;
};

describe('content-script-registration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    scripting.getRegisteredContentScripts.mockResolvedValue([]);
    scripting.registerContentScripts.mockResolvedValue(undefined);
    scripting.updateContentScripts.mockResolvedValue(undefined);
    scripting.executeScript.mockResolvedValue(undefined);
    scripting.insertCSS.mockResolvedValue(undefined);
    Browser.tabs.sendMessage = vi.fn().mockRejectedValue(new Error('missing'));
  });

  it('builds a host permission match pattern', () => {
    expect(getContentScriptPattern('git.example.local')).toBe(
      '*://git.example.local/*'
    );
  });

  it('registers the content script when no dynamic script exists yet', async () => {
    await registerContentScriptForHost('git.example.local');

    expect(scripting.registerContentScripts).toHaveBeenCalledWith([
      {
        id: expect.stringMatching(/^treeglyph-icons-host-/),
        js: ['./main.js'],
        css: ['./injected-startup.css', './injected-styles.css'],
        matches: ['*://git.example.local/*'],
        runAt: 'document_start',
      },
    ]);
    expect(scripting.updateContentScripts).not.toHaveBeenCalled();
  });

  it('registers a new host separately without changing the existing shared script', async () => {
    scripting.getRegisteredContentScripts.mockResolvedValue([
      { id: CONTENT_SCRIPT_ID, matches: ['*://git.internal/*'] },
    ]);

    await registerContentScriptForHost('git.example.local');

    expect(scripting.registerContentScripts).toHaveBeenCalledWith([
      expect.objectContaining({
        id: expect.stringMatching(/^treeglyph-icons-host-/),
        matches: ['*://git.example.local/*'],
      }),
    ]);
    expect(scripting.updateContentScripts).not.toHaveBeenCalled();
  });

  it('does not duplicate an already registered custom host', async () => {
    scripting.getRegisteredContentScripts.mockResolvedValue([
      { id: CONTENT_SCRIPT_ID, matches: ['*://git.example.local/*'] },
    ]);

    await registerContentScriptForHost('git.example.local');

    expect(scripting.registerContentScripts).not.toHaveBeenCalled();
    expect(scripting.updateContentScripts).not.toHaveBeenCalled();
  });

  it('does not re-register a host already covered by its dedicated script', async () => {
    await registerContentScriptForHost('git.example.local');
    const [[script]] = scripting.registerContentScripts.mock.calls[0];
    scripting.registerContentScripts.mockClear();
    scripting.getRegisteredContentScripts.mockResolvedValue([script]);
    await registerContentScriptForHost('http://git.example.local:3000/project');
    expect(scripting.registerContentScripts).not.toHaveBeenCalled();
    expect(scripting.updateContentScripts).not.toHaveBeenCalled();
  });

  it('repairs a missing match on the dedicated script without touching the legacy script', async () => {
    await registerContentScriptForHost('git.example.local');
    const [[script]] = scripting.registerContentScripts.mock.calls[0];
    scripting.registerContentScripts.mockClear();
    scripting.getRegisteredContentScripts.mockResolvedValue([
      { id: CONTENT_SCRIPT_ID, matches: ['*://other.example.test/*'] },
      { ...script, matches: [] },
    ]);
    await registerContentScriptForHost('git.example.local');
    expect(scripting.updateContentScripts).toHaveBeenCalledWith([
      { id: script.id, matches: ['*://git.example.local/*'] },
    ]);
    expect(scripting.registerContentScripts).not.toHaveBeenCalled();
  });

  it('propagates a real registration failure if there is no winning registration', async () => {
    scripting.registerContentScripts.mockRejectedValueOnce(
      new Error('registration refused')
    );
    await expect(
      registerContentScriptForHost('git.example.local')
    ).rejects.toThrow('registration refused');
  });

  describe('overlapping registration from separate extension contexts', () => {
    type Script = { id: string; matches: string[] };

    // Both contexts observe the same initial browser snapshot. There is no
    // JavaScript mutex shared between a popup and a background worker.
    const installRegistry = (initial: Script[]) => {
      const registry = new Map(initial.map((script) => [script.id, script]));
      let reads = 0;
      let release!: () => void;
      const bothRead = new Promise<void>((resolve) => {
        release = resolve;
      });
      scripting.getRegisteredContentScripts.mockImplementation(
        async ({ ids }: { ids: string[] }) => {
          const snapshot = Array.from(registry.values())
            .filter((script) => ids.includes(script.id))
            .map((script) => ({ ...script, matches: [...script.matches] }));
          reads += 1;
          if (reads === 2) release();
          await bothRead;
          return snapshot;
        }
      );
      scripting.registerContentScripts.mockImplementation(
        async (scripts: Script[]) => {
          for (const script of scripts) {
            if (registry.has(script.id)) throw new Error('duplicate script id');
            registry.set(script.id, script);
          }
        }
      );
      scripting.updateContentScripts.mockImplementation(
        async (scripts: Script[]) => {
          for (const script of scripts) {
            if (!registry.has(script.id)) throw new Error('missing script');
            registry.set(script.id, script);
          }
        }
      );
      return registry;
    };

    it('does not drop a legacy or concurrently registered host', async () => {
      const legacy = {
        id: CONTENT_SCRIPT_ID,
        matches: ['*://a.example.test/*'],
      };
      const registry = installRegistry([legacy]);
      await Promise.all([
        registerContentScriptForHost('b.example.test'),
        registerContentScriptForHost('c.example.test'),
      ]);
      expect(
        Array.from(registry.values())
          .flatMap(({ matches }) => matches)
          .sort()
      ).toEqual([
        '*://a.example.test/*',
        '*://b.example.test/*',
        '*://c.example.test/*',
      ]);
      expect(registry.get(CONTENT_SCRIPT_ID)).toEqual(legacy);
    });

    it('accepts a concurrent registration for the same canonical host', async () => {
      const registry = installRegistry([]);
      await Promise.all([
        registerContentScriptForHost('https://one.example.test:8443/path'),
        registerContentScriptForHost('http://one.example.test/other'),
      ]);
      expect(registry.size).toBe(1);
      expect(Array.from(registry.values())[0].matches).toEqual([
        '*://one.example.test/*',
      ]);
    });
  });

  it('executes the content script immediately when the current tab is not registered yet', async () => {
    await ensureContentScriptRegisteredForTab({
      id: 123,
      url: 'https://git.example.local/org/repo',
      index: 0,
      highlighted: false,
      active: true,
      pinned: false,
      incognito: false,
    } as Browser.Tabs.Tab);

    expect(scripting.insertCSS).toHaveBeenCalledWith({
      files: ['./injected-startup.css', './injected-styles.css'],
      target: { tabId: 123 },
    });
    expect(scripting.executeScript).toHaveBeenCalledWith({
      files: ['./main.js'],
      target: { tabId: 123 },
    });
    expect(scripting.registerContentScripts).toHaveBeenCalled();
  });

  it('does not execute the content script again when the current tab already has it', async () => {
    scripting.getRegisteredContentScripts.mockResolvedValue([
      { id: CONTENT_SCRIPT_ID, matches: ['*://git.example.local/*'] },
    ]);
    Browser.tabs.sendMessage = vi.fn().mockResolvedValue(true);

    await ensureContentScriptRegisteredForTab({
      id: 123,
      url: 'https://git.example.local/org/repo',
      index: 0,
      highlighted: false,
      active: true,
      pinned: false,
      incognito: false,
    } as Browser.Tabs.Tab);

    expect(scripting.executeScript).not.toHaveBeenCalled();
  });
});
