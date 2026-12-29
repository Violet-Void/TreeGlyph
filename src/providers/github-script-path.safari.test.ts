import { generateManifest } from 'material-icon-theme';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import github from './github';

const { sendMessage } = vi.hoisted(() => ({
  sendMessage: vi.fn<(request: { iconName: string }) => Promise<string>>(),
}));

vi.mock('webextension-polyfill', () => ({
  default: {
    runtime: {
      getURL: (name: string) => `safari-web-extension://test/${name}`,
      sendMessage,
    },
  },
}));
vi.mock('../icon-list.json', () => ({
  default: {
    file: 'file.svg',
    'script-terminal': 'script-terminal.svg',
    'script-terminal-light': 'script-terminal-light.svg',
  },
}));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const iconUrl = (iconName: string) => `data:image/svg+xml,${iconName}`;
const scriptRequests = () =>
  sendMessage.mock.calls.filter(
    ([request]) => request.iconName === 'script-terminal.svg'
  );

async function reusedDirectoryRow() {
  const { replaceIconInRow } = await import('../lib/replace-icon');
  document.body.innerHTML = `
    <nav data-testid="breadcrumbs">
      <a data-testid="breadcrumbs-repo-link" href="/owner/repo/tree/main">repo</a>
    </nav>
    <div class="react-directory-filename-column">
      <svg class="octicon-file"></svg><a href="/owner/repo/blob/main/docs/run">run</a>
    </div>`;
  const row = document.querySelector<HTMLElement>(
    '.react-directory-filename-column'
  )!;
  const provider = github();
  const manifest = generateManifest({});
  const repaint = (folder: string) => {
    row
      .querySelector('a')!
      .setAttribute('href', `/owner/repo/blob/main/${folder}/run`);
    replaceIconInRow(row, provider, manifest);
  };
  const renderedIcon = () =>
    row
      .querySelector('svg')!
      .getAttribute('data-treeglyph-icons-iconname');
  repaint('docs');
  await flush();
  expect(renderedIcon()).toBe('file.svg');
  return { repaint, renderedIcon };
}

describe('extensionless path transitions with Safari asset delivery', () => {
  beforeEach(() => {
    vi.resetModules();
    sendMessage
      .mockReset()
      .mockImplementation(async ({ iconName }) => iconUrl(iconName));
    document.documentElement.dataset.colorMode = 'dark';
  });

  it('retries a rejected asset request on the next callback for the same path', async () => {
    const { repaint, renderedIcon } = await reusedDirectoryRow();
    sendMessage.mockRejectedValueOnce(
      new Error('background request interrupted')
    );
    repaint('bin');
    await flush();
    expect(scriptRequests()).toHaveLength(1);
    expect(renderedIcon()).toBe('file.svg');

    repaint('bin');
    await flush();
    expect(scriptRequests()).toHaveLength(2);
    expect(renderedIcon()).toBe('script-terminal.svg');
  });

  it('discards a pending terminal icon after reverting to a path whose icon is still painted', async () => {
    const { repaint, renderedIcon } = await reusedDirectoryRow();
    let deliver!: (url: string) => void;
    sendMessage.mockReturnValueOnce(
      new Promise((resolve) => {
        deliver = resolve;
      })
    );
    repaint('bin');
    expect(scriptRequests()).toHaveLength(1);
    expect(renderedIcon()).toBe('file.svg');

    repaint('docs');
    await flush();
    deliver(iconUrl('script-terminal.svg'));
    await flush();
    expect(renderedIcon()).toBe('file.svg');

    repaint('bin');
    await flush();
    expect(renderedIcon()).toBe('script-terminal.svg');
    expect(scriptRequests()).toHaveLength(1);
  });

  it('switches an in-flight script icon to light and ignores the earlier dark reply', async () => {
    const { observePage } = await import('../lib/replace-icons');
    document.body.innerHTML = `
      <nav data-testid="breadcrumbs">
        <a data-testid="breadcrumbs-repo-link" href="/owner/repo/tree/main">repo</a>
      </nav>
      <div class="react-directory-filename-column">
        <svg class="octicon-file"></svg><a href="/owner/repo/blob/main/bin/run">run</a>
      </div>`;
    let deliverDark!: (url: string) => void;
    sendMessage.mockReturnValueOnce(
      new Promise((resolve) => {
        deliverDark = resolve;
      })
    );
    observePage(github(), 'react');
    const icon = document.querySelector(
      '.react-directory-filename-column svg'
    )!;
    const iconName = 'data-treeglyph-icons-iconname';
    expect(icon.hasAttribute(iconName)).toBe(false);
    expect(scriptRequests()).toHaveLength(1);

    document.documentElement.dataset.colorMode = 'light';
    await flush();
    expect(icon.getAttribute(iconName)).toBe('script-terminal-light.svg');

    deliverDark(iconUrl('script-terminal.svg'));
    await flush();
    expect(icon.getAttribute(iconName)).toBe('script-terminal-light.svg');
  });
});
