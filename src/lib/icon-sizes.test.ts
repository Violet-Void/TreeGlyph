import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let mockIconSize = 'md';

vi.mock('./user-config', () => ({
  getConfig: vi.fn(() => Promise.resolve(mockIconSize)),
}));

import { type IconSize, iconSizes, initIconSizes } from './icon-sizes';
import { getConfig } from './user-config';

const { addStorageListener } = vi.hoisted(() => ({
  addStorageListener: vi.fn(),
}));
vi.mock('webextension-polyfill', () => ({
  default: { storage: { onChanged: { addListener: addStorageListener } } },
}));

function notifyHostSize(size: string) {
  mockIconSize = size;
  const listener = addStorageListener.mock.calls[0]?.[0];
  expect(listener).toBeTypeOf('function');
  listener?.(
    { [`${window.location.hostname}:iconSize`]: { newValue: size } },
    'sync'
  );
}

describe('icon-sizes', () => {
  const observers = new Set<MutationObserver>();
  beforeEach(() => {
    mockIconSize = 'md';
    document.body.removeAttribute('data-treeglyph-icons-size');
    vi.clearAllMocks();
    vi.mocked(getConfig).mockReset();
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
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('iconSizes contains expected values', () => {
    expect(iconSizes).toEqual(['sm', 'md', 'lg', 'xl']);
  });

  it('subscribes to sync-storage changes for the effective size', () => {
    initIconSizes();
    expect(addStorageListener).toHaveBeenCalledOnce();
  });

  it('after DOMContentLoaded fires, body gets the correct data-treeglyph-icons-size attribute', async () => {
    mockIconSize = 'lg';
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    initIconSizes();
    await Promise.resolve();
    expect(
      document.body.hasAttribute('data-treeglyph-icons-size')
    ).toBe(false);

    const event = new Event('DOMContentLoaded');
    document.dispatchEvent(event);

    // Wait for the promise returned by getConfig to resolve
    await vi.waitFor(() => {
      expect(
        document.body.getAttribute('data-treeglyph-icons-size')
      ).toBe('lg');
    });
  });

  it('ignores a late initial read after a newer host size notification', async () => {
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
    let finish!: (value: IconSize) => void;
    vi.mocked(getConfig).mockReturnValueOnce(
      new Promise<IconSize>((resolve) => {
        finish = resolve;
      })
    );
    initIconSizes();
    notifyHostSize('sm');
    finish('xl');
    await Promise.resolve();
    expect(
      document.body.getAttribute('data-treeglyph-icons-size')
    ).toBe('sm');
  });

  it.each(['initial read', 'attribute repair'])(
    'recovers from one transient %s failure without unrelated mutations',
    async (stage) => {
      vi.useFakeTimers();
      vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
      const read = vi.mocked(getConfig);
      mockIconSize = 'xl';
      if (stage === 'initial read') {
        read.mockRejectedValueOnce(new Error('temporary storage failure'));
      }
      initIconSizes();
      await vi.advanceTimersByTimeAsync(0);
      if (stage === 'attribute repair') {
        expect(
          document.body.getAttribute('data-treeglyph-icons-size')
        ).toBe('xl');
        read.mockRejectedValueOnce(new Error('temporary storage failure'));
        document.body.removeAttribute('data-treeglyph-icons-size');
        await vi.advanceTimersByTimeAsync(0);
      }
      expect(
        document.body.hasAttribute('data-treeglyph-icons-size')
      ).toBe(false);
      const attempts = read.mock.calls.length;
      await vi.advanceTimersByTimeAsync(1000);
      expect(read).toHaveBeenCalledTimes(attempts + 1);
      expect(
        document.body.getAttribute('data-treeglyph-icons-size')
      ).toBe('xl');
    }
  );

  it('stops after the second failed read until a genuine change', async () => {
    vi.useFakeTimers();
    vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
    const read = vi.mocked(getConfig);
    read
      .mockRejectedValueOnce(new Error('unavailable'))
      .mockRejectedValueOnce(new Error('still unavailable'));
    initIconSizes();
    await vi.advanceTimersByTimeAsync(60_000);
    document.body.setAttribute('class', 'navigation');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(read).toHaveBeenCalledTimes(2);
    expect(
      document.body.hasAttribute('data-treeglyph-icons-size')
    ).toBe(false);
    notifyHostSize('lg');
    await vi.advanceTimersByTimeAsync(0);
    expect(
      document.body.getAttribute('data-treeglyph-icons-size')
    ).toBe('lg');
  });

  it.each(['before', 'during'])(
    'ignores a superseded retry %s the read',
    async (phase) => {
      vi.useFakeTimers();
      vi.spyOn(document, 'readyState', 'get').mockReturnValue('complete');
      const read = vi.mocked(getConfig);
      read.mockRejectedValueOnce(new Error('temporary storage failure'));
      let finish: ((value: IconSize) => void) | undefined;
      if (phase === 'during') {
        read.mockReturnValueOnce(
          new Promise<IconSize>((resolve) => {
            finish = resolve;
          })
        );
      }
      initIconSizes();
      await vi.advanceTimersByTimeAsync(phase === 'before' ? 0 : 1000);
      expect(read).toHaveBeenCalledTimes(phase === 'before' ? 1 : 2);
      notifyHostSize('sm');
      const attempts = read.mock.calls.length;
      finish?.('xl');
      await vi.advanceTimersByTimeAsync(1000);
      expect(read).toHaveBeenCalledTimes(attempts);
      expect(
        document.body.getAttribute('data-treeglyph-icons-size')
      ).toBe('sm');
    }
  );

  it('the attribute is restored if removed from body (via MutationObserver)', async () => {
    mockIconSize = 'xl';
    initIconSizes();

    await vi.waitFor(() => {
      expect(
        document.body.getAttribute('data-treeglyph-icons-size')
      ).toBe('xl');
    });

    // Remove the attribute to trigger the MutationObserver
    document.body.removeAttribute('data-treeglyph-icons-size');

    await vi.waitFor(() => {
      expect(
        document.body.getAttribute('data-treeglyph-icons-size')
      ).toBe('xl');
    });
  });
});
