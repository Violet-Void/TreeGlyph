import { describe, expect, it, vi } from 'vitest';
import { Provider } from '../models';
import azure from '../providers/azure';
import { replaceElementWithIcon } from './replace-icon';

const { sendMessage } = vi.hoisted(() => ({
  sendMessage: vi.fn(
    async ({ iconName }: { iconName: string }) =>
      `data:image/svg+xml,${iconName}`
  ),
}));

vi.mock('webextension-polyfill', () => ({
  default: {
    runtime: {
      getURL: (name: string) => `safari-web-extension://test-id/${name}`,
      sendMessage,
    },
  },
}));

const flush = () => new Promise((resolve) => setTimeout(resolve));

describe('replaceElementWithIcon on Safari', () => {
  it('uses cached data: URLs instead of extension URLs', async () => {
    const provider = { replaceIcon: vi.fn() } as unknown as Provider;
    const a = document.createElement('svg');
    const b = document.createElement('svg');

    replaceElementWithIcon(a, 'ts.svg', 'a.ts', provider);
    replaceElementWithIcon(b, 'ts.svg', 'b.ts', provider);
    await flush();

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(provider.replaceIcon).toHaveBeenCalledTimes(2);
    const img = (provider.replaceIcon as ReturnType<typeof vi.fn>).mock
      .calls[0][1] as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('data:image/svg+xml,ts.svg');
  });

  it('ignores a stale icon when a newer one was requested', async () => {
    const provider = { replaceIcon: vi.fn() } as unknown as Provider;
    const el = document.createElement('svg');

    replaceElementWithIcon(el, 'folder.svg', 'src', provider);
    replaceElementWithIcon(el, 'folder-open.svg', 'src', provider);
    await flush();

    expect(provider.replaceIcon).toHaveBeenCalledTimes(1);
    const img = (provider.replaceIcon as ReturnType<typeof vi.fn>).mock
      .calls[0][1] as HTMLImageElement;
    expect(img.getAttribute('src')).toBe('data:image/svg+xml,folder-open.svg');
  });
});

describe('Safari deferred icon requests', () => {
  it('does not retrigger Azure row observers while a lookup is pending', async () => {
    const provider = azure();
    const row = document.createElement('div');
    const icon = document.createElement('span');
    row.append(icon);
    document.body.append(row);
    let resolveIcon!: (url: string) => void;
    sendMessage.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          resolveIcon = resolve;
        })
    );

    const replace = vi.fn(() => {
      // Bound the old-code negative control so it cannot starve this test.
      if (replace.mock.calls.length <= 10) {
        replaceElementWithIcon(icon, 'azure-deferred.svg', 'src', provider);
      }
    });
    provider.onAdd(row, replace);
    icon.classList.add('repos-folder-icon');
    await flush();

    expect(replace).toHaveBeenCalledTimes(1);
    expect(icon.querySelector('img')).toBeNull();
    resolveIcon('data:image/svg+xml,azure-deferred');
    await flush();
    expect(icon.querySelector('img')?.getAttribute('src')).toBe(
      'data:image/svg+xml,azure-deferred'
    );
    expect(replace).toHaveBeenCalledTimes(1);

    // Normal host navigation still triggers replacement once.
    icon.classList.remove('repos-folder-icon');
    await flush();
    expect(replace).toHaveBeenCalledTimes(2);
    row.remove();
  });

  it('installs only the newest request when an icon name cycles back', async () => {
    const provider = { replaceIcon: vi.fn() } as unknown as Provider;
    const icon = document.createElement('span');
    replaceElementWithIcon(icon, 'cycle-a.svg', 'first', provider);
    replaceElementWithIcon(icon, 'cycle-b.svg', 'second', provider);
    replaceElementWithIcon(icon, 'cycle-a.svg', 'latest', provider);
    await flush();
    expect(provider.replaceIcon).toHaveBeenCalledTimes(1);
    const img = (provider.replaceIcon as ReturnType<typeof vi.fn>).mock
      .calls[0][1] as HTMLImageElement;
    expect(img.getAttribute('data-treeglyph-icons-filename')).toBe(
      'latest'
    );
  });

  it('coalesces duplicate in-flight requests and retries a rejected lookup', async () => {
    const provider = { replaceIcon: vi.fn() } as unknown as Provider;
    const icon = document.createElement('span');
    const before = sendMessage.mock.calls.length;
    sendMessage.mockRejectedValueOnce(new Error('offline'));
    replaceElementWithIcon(icon, 'retry.svg', 'file', provider);
    replaceElementWithIcon(icon, 'retry.svg', 'file', provider);
    await flush();
    expect(sendMessage.mock.calls.length - before).toBe(1);
    expect(provider.replaceIcon).not.toHaveBeenCalled();

    replaceElementWithIcon(icon, 'retry.svg', 'file', provider);
    await flush();
    expect(sendMessage.mock.calls.length - before).toBe(2);
    expect(provider.replaceIcon).toHaveBeenCalledTimes(1);
  });
});
