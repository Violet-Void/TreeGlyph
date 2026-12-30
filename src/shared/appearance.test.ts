import { expect, it, vi } from 'vitest';
import {
  appearanceKey,
  createAppearanceStore,
  previousAppearanceKey,
} from './appearance';

function fixture() {
  let settle!: (value: Record<string, unknown>) => void;
  type Listener = (
    change: Record<string, { newValue?: unknown }>,
    area: string
  ) => void;
  const listeners = new Set<Listener>();
  const storage = {
    local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) },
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

it('recovers after a transient read and reconciles a successful no-event same-value save', async () => {
  const x = fixture();
  x.storage.sync.get
    .mockRejectedValueOnce(Error('first read failed'))
    .mockResolvedValueOnce({ [appearanceKey]: 'light' });
  x.store.subscribe(vi.fn());
  await vi.waitFor(() => expect(x.store.snapshot()).toBe('light'));
  expect(x.storage.sync.get).toHaveBeenCalledTimes(2);

  const y = fixture();
  y.storage.sync.get.mockRejectedValue(Error('temporarily unavailable'));
  y.store.subscribe(vi.fn());
  await vi.waitFor(() => expect(y.storage.sync.get).toHaveBeenCalledTimes(2));
  expect(y.store.snapshot()).toBe('dark');
  // Storage already contains Light; successful redundant writes need not emit onChanged.
  expect(y.store.snapshot()).toBe('dark');
  await y.store.set('light');
  expect(y.store.snapshot()).toBe('light');
  const notify = vi.fn();
  const off = y.store.subscribe(notify);
  await y.store.set('light'); // Already Light: no storage event and no redundant render.
  expect(y.storage.sync.set).toHaveBeenCalledTimes(2);
  expect(y.store.snapshot()).toBe('light');
  expect(notify).not.toHaveBeenCalled();
  off();
});

it('does not apply an old save completion over a newer user choice or storage event', async () => {
  const x = fixture();
  let finish!: () => void;
  x.storage.sync.set.mockImplementationOnce(
    () =>
      new Promise<void>((r) => {
        finish = r;
      })
  );
  x.store.subscribe(vi.fn());
  const first = x.store.set('light');
  await x.store.set('system');
  finish();
  await first;
  x.read({ [appearanceKey]: 'dark' });
  await Promise.resolve();
  expect(x.store.snapshot()).toBe('system');

  x.storage.sync.set.mockImplementationOnce(
    () =>
      new Promise<void>((r) => {
        finish = r;
      })
  );
  const pending = x.store.set('light');
  x.change('dark');
  finish();
  await pending;
  expect(x.store.snapshot()).toBe('dark');
});

it.each([false, true])(
  'keeps the newest successful no-event save when a newer write fails (reject first: %s)',
  async (rejectFirst) => {
    const x = fixture();
    x.store.subscribe(vi.fn());
    let finish!: () => void;
    let fail!: (e: Error) => void;
    x.storage.sync.set
      .mockImplementationOnce(
        () =>
          new Promise<void>((r) => {
            finish = r;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise<void>((_, reject) => {
            fail = reject;
          })
      );
    const first = x.store.set('light');
    const second = expect(x.store.set('light-paper')).rejects.toThrow(
      'offline'
    );
    if (rejectFirst) {
      fail(Error('offline'));
      await second;
    }
    finish();
    await first;
    if (!rejectFirst) {
      fail(Error('offline'));
      await second;
    }
    x.read({ [appearanceKey]: 'dark' }); // The outstanding initial read is older than that success.
    await Promise.resolve();
    expect(x.store.snapshot()).toBe('light');
  }
);
it('the later successful write also wins when the earlier one finishes first', async () => {
  const x = fixture();
  let endA!: () => void;
  let endB!: () => void;
  x.storage.sync.set
    .mockImplementationOnce(
      () =>
        new Promise<void>((r) => {
          endA = r;
        })
    )
    .mockImplementationOnce(
      () =>
        new Promise<void>((r) => {
          endB = r;
        })
    );
  const a = x.store.set('light');
  const b = x.store.set('light-paper');
  endA();
  await a;
  endB();
  await b;
  expect(x.store.snapshot()).toBe('light-paper');
});

it('migrates only a valid legacy fallback, never overwriting the authoritative synced key', async () => {
  const x = fixture();
  const ui = createAppearanceStore(() => x.storage, 'light');
  ui.subscribe(vi.fn());
  x.read({});
  await vi.waitFor(() =>
    expect(x.storage.local.set).toHaveBeenCalledWith({
      [previousAppearanceKey]: 'light',
    })
  );
  expect(x.storage.sync.set).not.toHaveBeenCalled();
  x.change('dark');
  // Even a delayed legacy fallback notification cannot change the explicit choice.
  for (const cb of x.listeners)
    cb({ [previousAppearanceKey]: { newValue: 'light' } }, 'local');
  expect(ui.snapshot()).toBe('dark');

  const y = fixture();
  const second = createAppearanceStore(() => y.storage, 'light');
  second.subscribe(vi.fn());
  y.read({ [appearanceKey]: 'system' });
  await vi.waitFor(() => expect(second.snapshot()).toBe('system'));
  expect(y.storage.local.set).not.toHaveBeenCalled();
  expect(y.storage.sync.set).not.toHaveBeenCalled();
});
