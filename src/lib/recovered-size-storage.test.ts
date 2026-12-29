import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Keep the production webextension polyfill, getConfig and clearConfig. Only
// Chrome's native storage boundary is simulated; remove emits a real-shaped
// storage.onChanged deletion (oldValue, with no newValue).
type ChangeSet = Record<string, { oldValue: unknown }>;
const fixture = vi.hoisted(() => {
  const values = new Map<string, unknown>();
  const listeners = new Set<(changes: ChangeSet, area: string) => void>();
  const get = vi.fn();
  const chrome = {
    runtime: { id: 'material-icons-test' },
    storage: {
      onChanged: {
        addListener: (fn: (changes: ChangeSet, area: string) => void) =>
          listeners.add(fn),
      },
      sync: {
        get,
        remove: (key: string, done: () => void) => {
          const oldValue = values.get(key);
          if (values.delete(key)) {
            for (const fn of listeners) fn({ [key]: { oldValue } }, 'sync');
          }
          done();
        },
      },
    },
  };
  vi.stubGlobal('chrome', chrome);
  const snapshot = (defaults: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(defaults).map(([key, fallback]) => [
        key,
        values.has(key) ? values.get(key) : fallback,
      ])
    );
  return { values, listeners, get, snapshot };
});

import { initIconSizes } from './icon-sizes';
import { clearConfig } from './user-config';

const attr = 'data-treeglyph-icons-size';
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('saved size in a recovered document', () => {
  const observers = new Set<MutationObserver>();
  beforeEach(() => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
    document.body.removeAttribute(attr);
    fixture.listeners.clear();
    fixture.values.clear();
    fixture.values.set('default:iconSize', 'sm');
    fixture.values.set(`${window.location.hostname}:iconSize`, 'xl');
    fixture.get
      .mockReset()
      .mockImplementation(
        (
          defaults: Record<string, unknown>,
          done: (values: Record<string, unknown>) => void
        ) => done(fixture.snapshot(defaults))
      );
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
    vi.restoreAllMocks();
  });

  it('follows the global size after a host reset and the built-in size after a global reset', async () => {
    initIconSizes();
    await vi.waitFor(() => expect(document.body.getAttribute(attr)).toBe('xl'));
    await clearConfig('iconSize');
    await vi.waitFor(() => expect(document.body.getAttribute(attr)).toBe('sm'));
    await clearConfig('iconSize', 'default');
    await vi.waitFor(() => expect(document.body.getAttribute(attr)).toBe('md'));
  });

  it('does not resurrect a removed override when an older storage read returns', async () => {
    let finish!: () => void;
    fixture.get.mockImplementationOnce(
      (
        defaults: Record<string, unknown>,
        done: (values: Record<string, unknown>) => void
      ) => {
        const old = fixture.snapshot(defaults);
        finish = () => done(old);
      }
    );
    initIconSizes();
    await clearConfig('iconSize');
    await flush();
    finish();
    await flush();
    expect(document.body.getAttribute(attr)).toBe('sm');
  });
});
