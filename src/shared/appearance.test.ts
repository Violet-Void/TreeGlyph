import { expect, it, vi } from 'vitest';
import { appearanceKey, createAppearanceStore } from './appearance';

function fixture() {
  let settle!: (value: Record<string, unknown>) => void;
  type Listener = (
    change: Record<string, { newValue?: unknown }>,
    area: string
  ) => void;
  const listeners = new Set<Listener>();
  const storage = {
    sync: {
      get: vi.fn(
        () =>
          new Promise<Record<string, unknown>>((r) => {
            settle = r;
          })
      ),
      set: vi.fn(async () => {}),
    },
    onChanged: {
      addListener: (listener: Listener) => listeners.add(listener),
      removeListener: (listener: Listener) => listeners.delete(listener),
    },
  };
  return {
    store: createAppearanceStore(() => storage),
    listeners,
    storage,
    read: (value: Record<string, unknown>) => settle(value),
    change: (value: unknown, area = 'sync') => {
      for (const listener of listeners)
        listener({ [appearanceKey]: { newValue: value } }, area);
    },
  };
}

it('starts dark and lets the newest explicit preference win an overlapping initial read', async () => {
  const x = fixture();
  expect(x.store.snapshot()).toBe('dark');
  const notify = vi.fn();
  const off = x.store.subscribe(notify);
  x.change('light', 'local');
  expect(x.store.snapshot()).toBe('dark');
  x.change('system');
  x.read({ [appearanceKey]: 'light' });
  await Promise.resolve();
  expect(x.store.snapshot()).toBe('system');
  expect(notify).toHaveBeenCalledTimes(1);
  off();
  expect(x.listeners.size).toBe(0);
});

it('shares one storage listener, ignores stale reads after unmount, and restores defaults on removal', async () => {
  const x = fixture();
  const off = x.store.subscribe(vi.fn());
  const alsoOff = x.store.subscribe(vi.fn());
  expect(x.storage.sync.get).toHaveBeenCalledTimes(1);
  off();
  expect(x.listeners.size).toBe(1);
  x.change('light');
  expect(x.store.snapshot()).toBe('light');
  x.change(undefined);
  expect(x.store.snapshot()).toBe('dark');
  alsoOff();
  x.read({ [appearanceKey]: 'light' });
  await Promise.resolve();
  expect(x.store.snapshot()).toBe('dark');
  await x.store.set('system');
  expect(x.storage.sync.set).toHaveBeenCalledWith({
    [appearanceKey]: 'system',
  });
});
