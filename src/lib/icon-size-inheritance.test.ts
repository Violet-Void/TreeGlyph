import { describe, expect, it, vi } from 'vitest';
import { initIconSizes } from './icon-sizes';
import { clearConfig, setConfig } from './user-config';

type Changes = Record<string, { oldValue?: unknown; newValue?: unknown }>;
const { stored, listeners, reads } = vi.hoisted(() => ({
  stored: {} as Record<string, unknown>,
  listeners: [] as ((changes: Changes, area: string) => void)[],
  reads: vi.fn(),
}));

vi.mock('webextension-polyfill', () => ({
  default: {
    storage: {
      onChanged: {
        addListener: (listener: (changes: Changes, area: string) => void) =>
          listeners.push(listener),
      },
      sync: {
        get: async (defaults: Record<string, unknown>) => {
          reads();
          return Object.fromEntries(
            Object.entries(defaults).map(([key, fallback]) => [
              key,
              stored[key] ?? fallback,
            ])
          );
        },
        set: async (items: Record<string, unknown>) => {
          Object.assign(stored, items);
          const changes = Object.fromEntries(
            Object.entries(items).map(([key, newValue]) => [key, { newValue }])
          );
          for (const listener of listeners) listener(changes, 'sync');
        },
        remove: async (key: string) => {
          const oldValue = stored[key];
          delete stored[key];
          for (const listener of listeners)
            listener({ [key]: { oldValue } }, 'sync');
        },
      },
    },
  },
}));

describe('live icon size inheritance', () => {
  it('resolves removals using the host then default then built-in size; ignores other hosts', async () => {
    const host = window.location.hostname;
    const attr = 'data-treeglyph-icons-size';
    Object.assign(stored, {
      'default:iconSize': 'sm',
      [`${host}:iconSize`]: 'xl',
    });
    initIconSizes();
    document.dispatchEvent(new Event('DOMContentLoaded'));
    await vi.waitFor(() => expect(document.body.getAttribute(attr)).toBe('xl'));

    // Same operation as the options row's individual "Use default" action.
    await clearConfig('iconSize', host);
    await vi.waitFor(() => expect(document.body.getAttribute(attr)).toBe('sm'));

    await clearConfig('iconSize', 'default');
    await vi.waitFor(() => expect(document.body.getAttribute(attr)).toBe('md'));

    await setConfig('iconSize', 'lg', host);
    await vi.waitFor(() => expect(document.body.getAttribute(attr)).toBe('lg'));
    await setConfig('iconSize', 'sm', 'default');
    await Promise.resolve();
    expect(document.body.getAttribute(attr)).toBe('lg');

    // A storage change for another host must not even schedule a read.
    const before = reads.mock.calls.length;
    await setConfig('iconSize', 'xl', 'unrelated.example');
    await clearConfig('iconSize', 'unrelated.example');
    expect(reads.mock.calls.length).toBe(before);
    expect(document.body.getAttribute(attr)).toBe('lg');
  });
});
